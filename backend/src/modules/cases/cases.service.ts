import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { PageResponse } from '../../common/types/page-response.interface';
import { DatabaseService, DatabaseTransaction, NamedParams } from '../../database/database.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditAction } from '../audit-logs/audit-logs.types';
import { CreateCaseActivityDto } from './dto/create-case-activity.dto';
import { CreateCaseDto } from './dto/create-case.dto';
import { SearchCasesQuery } from './dto/search-cases.query';
import {
  Attachment,
  CASE_STATUSES,
  CaseActivity,
  CaseDetail,
  CaseRecord,
  CaseStatus,
  CaseSummary,
  CreatedCase,
  Subject,
  Vehicle,
} from './cases.types';

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export interface CaseAccessScope {
  condition: string;
  params: NamedParams;
}

const INTAKE_OFFICER_SCOPE = 'c.created_by = :current_user_id::uuid';
const CASE_OFFICER_SCOPE = `(c.assignee_id = :current_user_id::uuid OR c.assignee_id IS NULL)`;
const CASE_MANAGER_SCOPE = `c.assignee_id IS NOT NULL AND EXISTS (
  SELECT 1
  FROM users assigned_user
  JOIN roles assigned_role ON assigned_role.id = assigned_user.role_id
  WHERE assigned_user.id = c.assignee_id
    AND assigned_role.code = 'CASE_OFFICER'
)`;

/** Xây dựng scope dữ liệu theo role; permission CASE_VIEW vẫn do JwtAuthGuard kiểm tra. */
export function buildCaseAccessScope(actor: CurrentUserContext): CaseAccessScope {
  switch (actor.role_code) {
    case 'INTAKE_OFFICER':
      return {
        condition: INTAKE_OFFICER_SCOPE,
        params: { current_user_id: actor.id },
      };
    case 'CASE_OFFICER':
      return {
        condition: CASE_OFFICER_SCOPE,
        params: { current_user_id: actor.id },
      };
    case 'CASE_MANAGER':
      return {
        condition: CASE_MANAGER_SCOPE,
        params: {},
      };
    default:
      return { condition: 'FALSE', params: {} };
  }
}

/**
 * Điều kiện lọc của GET /cases, dùng chung cho câu đếm và câu lấy dữ liệu.
 * Tham số nào null thì điều kiện đó luôn đúng (không lọc).
 */
const SEARCH_CONDITIONS = `(:keyword::text IS NULL OR c.code ILIKE :keyword ESCAPE '\\' OR c.title ILIKE :keyword ESCAPE '\\')
  AND (:status::text IS NULL OR c.status = :status)
  AND (:assignee_id::uuid IS NULL OR c.assignee_id = :assignee_id::uuid)
  AND (
    :unassigned::boolean IS NULL
    OR (:unassigned::boolean = TRUE AND c.assignee_id IS NULL)
    OR (:unassigned::boolean = FALSE AND c.assignee_id IS NOT NULL)
  )
  AND (:from_ts::timestamptz IS NULL OR c.created_at >= :from_ts::timestamptz)
  AND (:to_ts::timestamptz IS NULL OR c.created_at <= :to_ts::timestamptz)
  AND (:to_date::date IS NULL OR c.created_at < :to_date::date + 1)`;

/** Thoát ký tự đặc biệt của LIKE để từ khóa như "50%" hay "a_b" được tìm đúng nguyên văn. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** Nội dung diễn biến đầu tiên khi hồ sơ được tạo. */
export const RECEIVED_ACTIVITY_CONTENT = 'Tiếp nhận hồ sơ vụ việc';

@Injectable()
export class CasesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  /**
   * Tra cứu hồ sơ (G13-061): lọc theo từ khóa (mã/tiêu đề), trạng thái, cán bộ xử lý,
   * khoảng thời gian tiếp nhận; phân trang theo PageResponse chung, hồ sơ mới nhất trước.
   * Câu SQL cố định: điều kiện nào không truyền (null) thì tự bỏ qua, không ghép chuỗi theo bộ lọc.
   */
  async search(query: SearchCasesQuery, actor: CurrentUserContext): Promise<PageResponse<CaseSummary>> {
    const { page, limit } = query;
    const scope = buildCaseAccessScope(actor);
    const filter = this.toSearchParams(query, scope.params);
    const whereClause = `${SEARCH_CONDITIONS} AND ${scope.condition}`;

    const [countRows, items] = await Promise.all([
      this.db.queryNamed<{ total: number }>(
        `SELECT COUNT(*)::int AS total
         FROM cases c
         WHERE ${whereClause}`,
        filter,
      ),
      this.db.queryNamed<CaseSummary>(
        `SELECT c.id, c.code, c.title, c.occurred_at, c.location, c.status, c.assignee_id, c.created_at,
                u.full_name AS assignee_name
         FROM cases c
         LEFT JOIN users u ON c.assignee_id = u.id
         WHERE ${whereClause}
         ORDER BY c.created_at DESC, c.id DESC
         LIMIT :limit OFFSET :offset`,
        { ...filter, limit, offset: (page - 1) * limit },
      ),
    ]);

    return { items, total: countRows[0]?.total ?? 0, page, limit };
  }

  /** Chuẩn hóa query thành tham số cho SEARCH_CONDITIONS; giá trị null nghĩa là không lọc. */
  private toSearchParams(query: SearchCasesQuery, scopeParams: NamedParams): NamedParams {
    if (query.from && query.to && new Date(query.from) > new Date(query.to)) {
      throw new BadRequestException('from phải nhỏ hơn hoặc bằng to');
    }
    if (query.unassigned === 'true' && query.assignee_id) {
      throw new BadRequestException('Không thể lọc đồng thời unassigned=true và assignee_id');
    }
    const keyword = query.keyword?.trim();
    // Chỉ truyền ngày (YYYY-MM-DD) cho "to" thì lấy trọn ngày đó.
    const toIsDateOnly = !!query.to && DATE_ONLY_REGEX.test(query.to);

    return {
      keyword: keyword ? `%${escapeLike(keyword)}%` : null,
      status: query.status ?? null,
      assignee_id: query.assignee_id ?? null,
      unassigned: query.unassigned === undefined ? null : query.unassigned === 'true',
      from_ts: query.from ?? null,
      to_ts: query.to && !toIsDateOnly ? query.to : null,
      to_date: toIsDateOnly ? query.to : null,
      ...scopeParams,
    };
  }

  /**
   * Chi tiết hồ sơ (G13-061) theo UUID hoặc mã hồ sơ, kèm diễn biến, tệp (chưa gỡ),
   * đối tượng và phương tiện. Ghi nhật ký VIEW: SUCCESS khi xem được, FAILED khi không tìm thấy.
   */
  async findOne(idOrCode: string, actor: CurrentUserContext, ipAddress: string | null): Promise<CaseDetail> {
    const scope = buildCaseAccessScope(actor);
    const caseItem = await this.findCaseWithAssignee(idOrCode, scope);
    if (!caseItem) {
      const identity = await this.findCaseIdentity(idOrCode);
      if (identity) {
        throw new ForbiddenException('Bạn không có quyền truy cập hồ sơ này');
      }
      await this.logAction(actor, ipAddress, null, 'VIEW', 'FAILED');
      throw new NotFoundException('Không tìm thấy hồ sơ vụ việc');
    }

    const [activities, attachments, subjects, vehicles] = await Promise.all([
      this.findActivities(caseItem.id),
      this.findAttachments(caseItem.id),
      this.findSubjects(caseItem.id),
      this.findVehicles(caseItem.id),
    ]);

    await this.logAction(actor, ipAddress, caseItem.id, 'VIEW', 'SUCCESS');
    return { ...caseItem, activities, attachments, subjects, vehicles };
  }

  /**
   * So sánh id dưới dạng text nên không cần ép kiểu uuid: chuỗi không phải UUID
   * (vd. HS-2026-0001) vẫn chạy được một câu SQL cố định.
   */
  private async findCaseWithAssignee(
    idOrCode: string,
    scope: CaseAccessScope,
  ): Promise<(CaseRecord & { assignee_name: string | null; created_by_name: string | null }) | null> {
    const rows = await this.db.queryNamed<
      CaseRecord & { assignee_name: string | null; created_by_name: string | null }
    >(
      `SELECT c.*, u.full_name AS assignee_name, creator.full_name AS created_by_name
       FROM cases c
       LEFT JOIN users u ON c.assignee_id = u.id
       LEFT JOIN users creator ON c.created_by = creator.id
       WHERE (c.code = :key OR c.id::text = :key)
         AND ${scope.condition}`,
      { key: idOrCode, ...scope.params },
    );
    return rows[0] ?? null;
  }

  private async findCaseIdentity(idOrCode: string): Promise<{ id: string } | null> {
    const rows = await this.db.queryNamed<{ id: string }>(
      'SELECT id FROM cases WHERE code = :key OR id::text = :key',
      { key: idOrCode },
    );
    return rows[0] ?? null;
  }

  /** Diễn biến xử lý, mới nhất trước, kèm họ tên người thực hiện. */
  private findActivities(caseId: string): Promise<CaseActivity[]> {
    return this.db.queryNamed<CaseActivity>(
      `SELECT ca.*, u.full_name AS actor_name
       FROM case_activities ca
       JOIN users u ON ca.actor_id = u.id
       WHERE ca.case_id = :case_id
       ORDER BY ca.created_at DESC, ca.id DESC`,
      { case_id: caseId },
    );
  }

  /** Tệp đính kèm còn hiệu lực (đã gỡ thì ẩn, tệp gốc vẫn giữ), kèm họ tên người tải lên. */
  private findAttachments(caseId: string): Promise<Attachment[]> {
    return this.db.queryNamed<Attachment>(
      `SELECT a.*, u.full_name AS uploaded_by_name
       FROM attachments a
       JOIN users u ON a.uploaded_by = u.id
       WHERE a.case_id = :case_id AND a.is_removed = FALSE
       ORDER BY a.created_at DESC, a.id DESC`,
      { case_id: caseId },
    );
  }

  /** Đối tượng đang liên kết với hồ sơ, kèm vai trò, ghi chú và thời điểm liên kết. */
  private findSubjects(caseId: string): Promise<Subject[]> {
    return this.db.queryNamed<Subject>(
      `SELECT s.*, cs.role_in_case, cs.note, cs.created_at AS linked_at
       FROM subjects s
       JOIN case_subjects cs ON s.id = cs.subject_id
       WHERE cs.case_id = :case_id
       ORDER BY cs.created_at DESC, s.id DESC`,
      { case_id: caseId },
    );
  }

  /** Phương tiện đang liên kết với hồ sơ, theo thời điểm liên kết mới nhất trước. */
  private findVehicles(caseId: string): Promise<Vehicle[]> {
    return this.db.queryNamed<Vehicle>(
      `SELECT v.*, cv.note, cv.created_at AS linked_at
       FROM vehicles v
       JOIN case_vehicles cv ON v.id = cv.vehicle_id
       WHERE cv.case_id = :case_id
       ORDER BY cv.created_at DESC, v.id DESC`,
      { case_id: caseId },
    );
  }

  /**
   * Tạo hồ sơ vụ việc (G13-060).
   * - Hồ sơ và diễn biến RECEIVED của người tạo được lưu trong CÙNG một transaction:
   *   một trong hai lỗi thì cả hai cùng bị hủy, không có hồ sơ thiếu diễn biến.
   * - Mã hồ sơ (HS-<năm>-<số>) do database tự sinh.
   * - Ghi nhật ký CREATE: SUCCESS sau khi lưu xong, FAILED nếu tạo thất bại.
   */
  async create(dto: CreateCaseDto, actor: CurrentUserContext, ipAddress: string | null): Promise<CreatedCase> {
    try {
      const created = await this.saveCaseWithReceivedActivity(dto, actor);
      await this.logAction(actor, ipAddress, created.id, 'CREATE', 'SUCCESS');
      return created;
    } catch (error) {
      await this.logAction(actor, ipAddress, null, 'CREATE', 'FAILED');
      throw error;
    }
  }

  /**
   * G13-094: Case Officer tự nhận hồ sơ RECEIVED chưa có người phụ trách.
   * Người nhận được xác định từ CurrentUser, không lấy từ request body.
   * G13-096: lưu cập nhật, diễn biến và ASSIGN SUCCESS trong cùng transaction.
   */
  async claim(
    idOrCode: string,
    actor: CurrentUserContext,
    ipAddress: string | null,
  ): Promise<CaseRecord> {
    if (actor.role_code !== 'CASE_OFFICER') {
      throw new ForbiddenException(
        'Bạn không có quyền thực hiện thao tác này',
      );
    }

    // UPDATE có điều kiện phải là thao tác đầu tiên để giữ cơ chế chống tranh chấp G13-095.
    return this.db.transaction(async (tx) => {
      const rows = await tx.queryNamed<CaseRecord>(
        `UPDATE cases
         SET assignee_id = :actor_id::uuid,
             status = 'IN_PROGRESS',
             updated_at = NOW()
         WHERE (id::text = :key OR code = :key)
           AND assignee_id IS NULL
           AND status = 'RECEIVED'
         RETURNING *`,
        {
          key: idOrCode,
          actor_id: actor.id,
        },
      );

      if (rows.length > 0) {
        const claimed = rows[0];
        await tx.queryNamed(
          `INSERT INTO case_activities (case_id, actor_id, content, old_status, new_status)
           VALUES (:case_id::uuid, :actor_id::uuid, :content, 'RECEIVED', 'IN_PROGRESS')`,
          {
            case_id: claimed.id,
            actor_id: actor.id,
            content: 'Nhận xử lý hồ sơ vụ việc',
          },
        );
        await this.auditLogs.logInTransaction(tx, {
          user_id: actor.id,
          username: actor.username,
          case_id: claimed.id,
          action: 'ASSIGN',
          result: 'SUCCESS',
          ip_address: ipAddress,
        });
        return claimed;
      }

      const existing = await tx.queryNamed<
        Pick<CaseRecord, 'assignee_id' | 'status'>
      >(
        `SELECT assignee_id, status
         FROM cases
         WHERE id::text = :key OR code = :key`,
        { key: idOrCode },
      );

      if (!existing.length) {
        throw new NotFoundException(
          'Không tìm thấy hồ sơ vụ việc',
        );
      }

      if (existing[0].assignee_id !== null) {
        throw new ConflictException(
          'Hồ sơ đã có người nhận',
        );
      }

      if (existing[0].status === 'COMPLETED') {
        throw new ConflictException(
          'Hồ sơ đã hoàn tất',
        );
      }

      if (existing[0].status !== 'RECEIVED') {
        throw new ConflictException(
          'Hồ sơ không ở trạng thái chờ tiếp nhận xử lý',
        );
      }

      throw new ConflictException(
        'Không thể tự nhận hồ sơ tại thời điểm hiện tại',
      );
    });
  }

  private async saveCaseWithReceivedActivity(dto: CreateCaseDto, actor: CurrentUserContext): Promise<CreatedCase> {
    const title = dto.title.trim();
    if (!title) {
      throw new BadRequestException('Tiêu đề hồ sơ (title) là bắt buộc');
    }

    return this.db.transaction(async (tx) => {
      if (dto.assignee_id) {
        await this.assertAssigneeExists(tx, dto.assignee_id);
      }
      const caseRecord = await this.insertCase(tx, dto, title, actor.id);
      const activity = await this.insertReceivedActivity(tx, caseRecord, actor);
      return { ...caseRecord, activities: [activity] };
    });
  }

  private async assertAssigneeExists(tx: DatabaseTransaction, assigneeId: string): Promise<void> {
    const assignees = await tx.queryNamed<{ id: string }>(
      'SELECT id FROM users WHERE id = :assignee_id::uuid FOR KEY SHARE',
      { assignee_id: assigneeId },
    );
    if (!assignees.length) {
      throw new BadRequestException('assignee_id không tồn tại');
    }
  }

  private async insertCase(
    tx: DatabaseTransaction,
    dto: CreateCaseDto,
    title: string,
    createdBy: string,
  ): Promise<CaseRecord> {
    const rows = await tx.queryNamed<CaseRecord>(
      `INSERT INTO cases (title, occurred_at, location, summary, assignee_id, created_by)
       VALUES (:title, :occurred_at::timestamptz, :location, :summary, :assignee_id::uuid, :created_by::uuid)
       RETURNING *`,
      {
        title,
        occurred_at: dto.occurred_at ?? null,
        location: dto.location ?? null,
        summary: dto.summary ?? null,
        assignee_id: dto.assignee_id ?? null,
        created_by: createdBy,
      },
    );
    return rows[0];
  }

  /** Diễn biến đầu tiên: người tạo tiếp nhận hồ sơ, trạng thái mới = trạng thái ban đầu của hồ sơ (RECEIVED). */
  private async insertReceivedActivity(
    tx: DatabaseTransaction,
    caseRecord: CaseRecord,
    actor: CurrentUserContext,
  ): Promise<CaseActivity> {
    const rows = await tx.queryNamed<CaseActivity>(
      `INSERT INTO case_activities (case_id, actor_id, content, old_status, new_status)
       VALUES (:case_id::uuid, :actor_id::uuid, :content, NULL, :new_status)
       RETURNING *`,
      {
        case_id: caseRecord.id,
        actor_id: actor.id,
        content: RECEIVED_ACTIVITY_CONTENT,
        new_status: caseRecord.status,
      },
    );
    return { ...rows[0], actor_name: actor.full_name };
  }

  /**
   * Ghi nhận diễn biến xử lý cho hồ sơ (G13-090).
   * - Khóa dòng hồ sơ trong transaction để ghi nhận chính xác old_status / new_status và cập nhật trạng thái hồ sơ (nếu có).
   * - Tự động gắn người thực hiện (actor_id từ người đăng nhập) và thời điểm tạo (created_at = NOW()).
   * - Ghi nhật ký CREATE khi chỉ thêm diễn biến, UPDATE khi đồng thời đổi trạng thái.
   */
  async createActivity(
    idOrCode: string,
    dto: CreateCaseActivityDto,
    actor: CurrentUserContext,
    ipAddress: string | null,
  ): Promise<CaseActivity> {
    let resolvedCaseId: string | null = null;
    let auditAction: AuditAction = 'CREATE';
    const scope = buildCaseAccessScope(actor);
    try {
      const content = this.normalizeActivityContent(dto.content);
      const requestedStatus = this.validateRequestedStatus(dto.new_status);

      if (content === null && requestedStatus === undefined) {
        throw new BadRequestException('Cần cung cấp nội dung diễn biến hoặc trạng thái mới');
      }

      const activity = await this.db.transaction(async (tx) => {
        const caseRecord = await this.lockCaseByIdOrCode(tx, idOrCode, scope);
        if (!caseRecord) {
          throw new NotFoundException('Không tìm thấy hồ sơ vụ việc');
        }
        resolvedCaseId = caseRecord.id;

        const hasStatusChange = requestedStatus !== undefined && requestedStatus !== caseRecord.status;
        if (hasStatusChange) auditAction = 'UPDATE';
        if (requestedStatus !== undefined && !hasStatusChange && content === null) {
          throw new BadRequestException('Trạng thái mới phải khác trạng thái hiện tại');
        }

        const oldStatus = hasStatusChange ? caseRecord.status : null;
        const newStatus = hasStatusChange ? requestedStatus : null;

        if (hasStatusChange) {
          await tx.queryNamed(
            `UPDATE cases
             SET status = :new_status, updated_at = NOW()
             WHERE id = :case_id::uuid`,
            { case_id: caseRecord.id, new_status: newStatus },
          );
        }

        const rows = await tx.queryNamed<CaseActivity>(
          `INSERT INTO case_activities (case_id, actor_id, content, old_status, new_status)
           VALUES (:case_id::uuid, :actor_id::uuid, :content, :old_status, :new_status)
           RETURNING *`,
          {
            case_id: caseRecord.id,
            actor_id: actor.id,
            content,
            old_status: oldStatus,
            new_status: newStatus,
          },
        );
        return { ...rows[0], actor_name: actor.full_name };
      });

      await this.logAction(actor, ipAddress, activity.case_id, auditAction, 'SUCCESS');
      return activity;
    } catch (error) {
      await this.logAction(actor, ipAddress, resolvedCaseId, auditAction, 'FAILED');
      throw error;
    }
  }

  private normalizeActivityContent(value: unknown): string | null {
    if (value === undefined) {
      return null;
    }
    if (typeof value !== 'string') {
      throw new BadRequestException('content phải là chuỗi');
    }
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      throw new BadRequestException('content không được để trống');
    }
    return trimmed;
  }

  private validateRequestedStatus(value: unknown): CaseStatus | undefined {
    if (value === undefined) {
      return undefined;
    }
    if (typeof value !== 'string' || !CASE_STATUSES.includes(value as CaseStatus)) {
      throw new BadRequestException(`new_status phải là một trong: ${CASE_STATUSES.join(', ')}`);
    }
    return value as CaseStatus;
  }

  private async lockCaseByIdOrCode(
    tx: DatabaseTransaction,
    idOrCode: string,
    scope: CaseAccessScope,
  ): Promise<{ id: string; status: CaseStatus } | null> {
    const key = typeof idOrCode === 'string' ? idOrCode.trim() : '';
    if (!key) {
      return null;
    }
    const rows = await tx.queryNamed<{ id: string; status: CaseStatus }>(
      `SELECT id, status
       FROM cases c
       WHERE (c.code = :key OR c.id::text = :key)
         AND ${scope.condition}
       FOR UPDATE`,
      { key, ...scope.params },
    );
    return rows[0] ?? null;
  }

  /** AuditLogsService.log() tự bắt lỗi, không làm hỏng luồng nghiệp vụ chính. */
  private logAction(
    actor: CurrentUserContext,
    ipAddress: string | null,
    caseId: string | null,
    action: AuditAction,
    result: 'SUCCESS' | 'FAILED',
  ): Promise<void> {
    return this.auditLogs.log({
      user_id: actor.id,
      username: actor.username,
      case_id: caseId,
      action,
      result,
      ip_address: ipAddress,
    });
  }
}
