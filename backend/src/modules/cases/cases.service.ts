import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { PageResponse } from '../../common/types/page-response.interface';
import { DatabaseService, DatabaseTransaction, NamedParams } from '../../database/database.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditAction } from '../audit-logs/audit-logs.types';
import { CreateCaseDto } from './dto/create-case.dto';
import { SearchCasesQuery } from './dto/search-cases.query';
import {
  Attachment,
  CaseActivity,
  CaseDetail,
  CaseRecord,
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
      // TODO(G13-088): Kích hoạt khi bảng cases bổ sung cột created_by.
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
      // Giữ nguyên hành vi hiện tại; guard vẫn quyết định permission CASE_VIEW.
      return { condition: 'TRUE', params: {} };
  }
}

/**
 * Điều kiện lọc của GET /cases, dùng chung cho câu đếm và câu lấy dữ liệu.
 * Tham số nào null thì điều kiện đó luôn đúng (không lọc).
 */
const SEARCH_CONDITIONS = `(:keyword::text IS NULL OR c.code ILIKE :keyword ESCAPE '\\' OR c.title ILIKE :keyword ESCAPE '\\')
  AND (:status::text IS NULL OR c.status = :status)
  AND (:assignee_id::uuid IS NULL OR c.assignee_id = :assignee_id::uuid)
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
    const scope = this.getAppliedCaseScope(actor);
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
    const keyword = query.keyword?.trim();
    // Chỉ truyền ngày (YYYY-MM-DD) cho "to" thì lấy trọn ngày đó.
    const toIsDateOnly = !!query.to && DATE_ONLY_REGEX.test(query.to);

    return {
      keyword: keyword ? `%${escapeLike(keyword)}%` : null,
      status: query.status ?? null,
      assignee_id: query.assignee_id ?? null,
      from_ts: query.from ?? null,
      to_ts: query.to && !toIsDateOnly ? query.to : null,
      to_date: toIsDateOnly ? query.to : null,
      ...scopeParams,
    };
  }

  /** PR 2 áp dụng scope cho CASE_OFFICER/CASE_MANAGER; INTAKE_OFFICER tạm giữ hành vi hiện tại. */
  private getAppliedCaseScope(actor: CurrentUserContext): CaseAccessScope {
    if (actor.role_code === 'INTAKE_OFFICER') {
      // TODO(G13-089): kích hoạt INTAKE_OFFICER scope sau khi created_by có trong DB.
      return { condition: 'TRUE', params: {} };
    }
    return buildCaseAccessScope(actor);
  }

  /**
   * Chi tiết hồ sơ (G13-061) theo UUID hoặc mã hồ sơ, kèm diễn biến, tệp (chưa gỡ),
   * đối tượng và phương tiện. Ghi nhật ký VIEW: SUCCESS khi xem được, FAILED khi không tìm thấy.
   */
  async findOne(idOrCode: string, actor: CurrentUserContext, ipAddress: string | null): Promise<CaseDetail> {
    const scope = this.getAppliedCaseScope(actor);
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
  ): Promise<(CaseRecord & { assignee_name: string | null }) | null> {
    const rows = await this.db.queryNamed<CaseRecord & { assignee_name: string | null }>(
      `SELECT c.*, u.full_name AS assignee_name
       FROM cases c
       LEFT JOIN users u ON c.assignee_id = u.id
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

  private async saveCaseWithReceivedActivity(dto: CreateCaseDto, actor: CurrentUserContext): Promise<CreatedCase> {
    const title = dto.title.trim();
    if (!title) {
      throw new BadRequestException('Tiêu đề hồ sơ (title) là bắt buộc');
    }

    return this.db.transaction(async (tx) => {
      if (dto.assignee_id) {
        await this.assertAssigneeExists(tx, dto.assignee_id);
      }
      const caseRecord = await this.insertCase(tx, dto, title);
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

  private async insertCase(tx: DatabaseTransaction, dto: CreateCaseDto, title: string): Promise<CaseRecord> {
    const rows = await tx.queryNamed<CaseRecord>(
      `INSERT INTO cases (title, occurred_at, location, summary, assignee_id)
       VALUES (:title, :occurred_at::timestamptz, :location, :summary, :assignee_id::uuid)
       RETURNING *`,
      {
        title,
        occurred_at: dto.occurred_at ?? null,
        location: dto.location ?? null,
        summary: dto.summary ?? null,
        assignee_id: dto.assignee_id ?? null,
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
