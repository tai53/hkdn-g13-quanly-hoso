import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { PageResponse } from '../../common/types/page-response.interface';
import { DatabaseService, DatabaseTransaction, NamedParams } from '../../database/database.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditAction } from '../audit-logs/audit-logs.types';
import { CreateCaseDto } from './dto/create-case.dto';
import { SearchCasesQuery } from './dto/search-cases.query';
import { UpdateCaseDto } from './dto/update-case.dto';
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
  async search(query: SearchCasesQuery): Promise<PageResponse<CaseSummary>> {
    const { page, limit } = query;
    const filter = this.toSearchParams(query);

    const [countRows, items] = await Promise.all([
      this.db.queryNamed<{ total: number }>(
        `SELECT COUNT(*)::int AS total
         FROM cases c
         WHERE ${SEARCH_CONDITIONS}`,
        filter,
      ),
      this.db.queryNamed<CaseSummary>(
        `SELECT c.id, c.code, c.title, c.occurred_at, c.location, c.status, c.assignee_id, c.created_at,
                u.full_name AS assignee_name
         FROM cases c
         LEFT JOIN users u ON c.assignee_id = u.id
         WHERE ${SEARCH_CONDITIONS}
         ORDER BY c.created_at DESC, c.id DESC
         LIMIT :limit OFFSET :offset`,
        { ...filter, limit, offset: (page - 1) * limit },
      ),
    ]);

    return { items, total: countRows[0]?.total ?? 0, page, limit };
  }

  /** Chuẩn hóa query thành tham số cho SEARCH_CONDITIONS; giá trị null nghĩa là không lọc. */
  private toSearchParams(query: SearchCasesQuery): NamedParams {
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
    };
  }

  /**
   * Chi tiết hồ sơ (G13-061) theo UUID hoặc mã hồ sơ, kèm diễn biến, tệp (chưa gỡ),
   * đối tượng và phương tiện. Ghi nhật ký VIEW: SUCCESS khi xem được, FAILED khi không tìm thấy.
   */
  async findOne(idOrCode: string, actor: CurrentUserContext, ipAddress: string | null): Promise<CaseDetail> {
    const caseItem = await this.findCaseWithAssignee(idOrCode);
    if (!caseItem) {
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
  private async findCaseWithAssignee(idOrCode: string): Promise<(CaseRecord & { assignee_name: string | null }) | null> {
    const rows = await this.db.queryNamed<CaseRecord & { assignee_name: string | null }>(
      `SELECT c.*, u.full_name AS assignee_name
       FROM cases c
       LEFT JOIN users u ON c.assignee_id = u.id
       WHERE c.code = :key OR c.id::text = :key`,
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

  /** Cập nhật thông tin hồ sơ và ghi audit UPDATE gắn với hồ sơ đích. */
  async update(idOrCode: string, dto: UpdateCaseDto, actor: CurrentUserContext, ipAddress: string | null): Promise<CaseRecord> {
    const fields = (['title', 'occurred_at', 'location', 'summary'] as const)
      .filter((field) => dto[field] !== undefined);
    if (fields.length === 0) throw new BadRequestException('Cần có ít nhất một trường để cập nhật');

    let caseId: string | null = null;
    try {
      const existing = await this.findCaseIdentity(idOrCode);
      if (!existing) throw new NotFoundException('Không tìm thấy hồ sơ vụ việc');
      caseId = existing.id;

      const assignments = fields.map((field) => `${field} = :${field}`).join(', ');
      const params: NamedParams = { id: idOrCode };
      for (const field of fields) {
        const value = dto[field];
        params[field] = field === 'title' && typeof value === 'string' ? value.trim() : value ?? null;
      }
      if (typeof params.title === 'string' && !params.title) {
        throw new BadRequestException('Tiêu đề hồ sơ (title) không được để trống');
      }

      const rows = await this.db.queryNamed<CaseRecord>(
        `UPDATE cases SET ${assignments}, updated_at = NOW()
         WHERE id::text = :id OR code = :id
         RETURNING *`,
        params,
      );
      if (!rows[0]) throw new NotFoundException('Không tìm thấy hồ sơ vụ việc');
      await this.logAction(actor, ipAddress, caseId, 'UPDATE', 'SUCCESS');
      return rows[0];
    } catch (error) {
      await this.logAction(actor, ipAddress, caseId, 'UPDATE', 'FAILED');
      throw error;
    }
  }

  /** Tự nhận hồ sơ chưa được phân công; UPDATE atomically ngăn hai người cùng nhận. */
  async claim(idOrCode: string, actor: CurrentUserContext, ipAddress: string | null): Promise<CaseRecord> {
    let caseId: string | null = null;
    try {
      const existing = await this.findCaseIdentity(idOrCode);
      if (!existing) throw new NotFoundException('Không tìm thấy hồ sơ vụ việc');
      caseId = existing.id;
      if (existing.assignee_id) throw new ConflictException('Hồ sơ đã có người phụ trách');

      const rows = await this.db.queryNamed<CaseRecord>(
        `UPDATE cases SET assignee_id = :actor_id::uuid, updated_at = NOW()
         WHERE id = :case_id::uuid AND assignee_id IS NULL
         RETURNING *`,
        { actor_id: actor.id, case_id: caseId },
      );
      if (!rows[0]) throw new ConflictException('Hồ sơ vừa được người khác nhận');
      await this.logAction(actor, ipAddress, caseId, 'ASSIGN', 'SUCCESS');
      return rows[0];
    } catch (error) {
      await this.logAction(actor, ipAddress, caseId, 'ASSIGN', 'FAILED');
      throw error;
    }
  }

  private async findCaseIdentity(idOrCode: string): Promise<Pick<CaseRecord, 'id' | 'assignee_id'> | null> {
    const rows = await this.db.queryNamed<Pick<CaseRecord, 'id' | 'assignee_id'>>(
      'SELECT id, assignee_id FROM cases WHERE id::text = :key OR code = :key',
      { key: idOrCode },
    );
    return rows[0] ?? null;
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
