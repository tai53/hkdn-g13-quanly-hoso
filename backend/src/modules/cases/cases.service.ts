import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { DatabaseService, DatabaseTransaction } from '../../database/database.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CreateCaseDto } from './dto/create-case.dto';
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

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Nội dung diễn biến đầu tiên khi hồ sơ được tạo. */
export const RECEIVED_ACTIVITY_CONTENT = 'Tiếp nhận hồ sơ vụ việc';

@Injectable()
export class CasesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  findAll(): Promise<CaseSummary[]> {
    return this.db.query<CaseSummary>(
      `SELECT
         id,
         code,
         title,
         occurred_at,
         location,
         status,
         assignee_id,
         created_at
       FROM cases
       ORDER BY created_at DESC`,
    );
  }

  async findOne(idOrCode: string): Promise<CaseDetail> {
    const isUuid = UUID_REGEX.test(idOrCode);
    const rows = await this.db.query<CaseRecord & { assignee_name: string | null }>(
      `SELECT c.*, u.full_name AS assignee_name
       FROM cases c
       LEFT JOIN users u ON c.assignee_id = u.id
       WHERE ${isUuid ? 'c.id = $1::uuid' : 'c.code = $1'}`,
      [idOrCode],
    );

    if (!rows.length) {
      throw new NotFoundException(`Không tìm thấy hồ sơ vụ việc: ${idOrCode}`);
    }

    const caseItem = rows[0];

    const [activities, attachments, subjects, vehicles] = await Promise.all([
      this.db.query<CaseActivity>(
        `SELECT ca.*, u.full_name AS actor_name
         FROM case_activities ca
         JOIN users u ON ca.actor_id = u.id
         WHERE ca.case_id = $1
         ORDER BY ca.created_at DESC`,
        [caseItem.id],
      ),
      this.db.query<Attachment>(
        `SELECT *
         FROM attachments
         WHERE case_id = $1 AND is_removed = FALSE
         ORDER BY created_at DESC`,
        [caseItem.id],
      ),
      this.db.query<Subject>(
        `SELECT s.*, cs.role_in_case, cs.note
         FROM subjects s
         JOIN case_subjects cs ON s.id = cs.subject_id
         WHERE cs.case_id = $1
         ORDER BY cs.created_at DESC`,
        [caseItem.id],
      ),
      this.db.query<Vehicle>(
        `SELECT v.*, cv.note
         FROM vehicles v
         JOIN case_vehicles cv ON v.id = cv.vehicle_id
         WHERE cv.case_id = $1
         ORDER BY v.created_at DESC`,
        [caseItem.id],
      ),
    ]);

    return {
      ...caseItem,
      activities,
      attachments,
      subjects,
      vehicles,
    };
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
      await this.logCreate(actor, ipAddress, created.id, 'SUCCESS');
      return created;
    } catch (error) {
      await this.logCreate(actor, ipAddress, null, 'FAILED');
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
    const assignees = await tx.query<{ id: string }>(
      'SELECT id FROM users WHERE id = $1::uuid FOR KEY SHARE',
      [assigneeId],
    );
    if (!assignees.length) {
      throw new BadRequestException('assignee_id không tồn tại');
    }
  }

  private async insertCase(tx: DatabaseTransaction, dto: CreateCaseDto, title: string): Promise<CaseRecord> {
    const rows = await tx.query<CaseRecord>(
      `INSERT INTO cases (title, occurred_at, location, summary, assignee_id)
       VALUES ($1, $2::timestamptz, $3, $4, $5::uuid)
       RETURNING *`,
      [title, dto.occurred_at ?? null, dto.location ?? null, dto.summary ?? null, dto.assignee_id ?? null],
    );
    return rows[0];
  }

  /** Diễn biến đầu tiên: người tạo tiếp nhận hồ sơ, trạng thái mới = trạng thái ban đầu của hồ sơ (RECEIVED). */
  private async insertReceivedActivity(
    tx: DatabaseTransaction,
    caseRecord: CaseRecord,
    actor: CurrentUserContext,
  ): Promise<CaseActivity> {
    const rows = await tx.query<CaseActivity>(
      `INSERT INTO case_activities (case_id, actor_id, content, old_status, new_status)
       VALUES ($1::uuid, $2::uuid, $3, NULL, $4)
       RETURNING *`,
      [caseRecord.id, actor.id, RECEIVED_ACTIVITY_CONTENT, caseRecord.status],
    );
    return { ...rows[0], actor_name: actor.full_name };
  }

  /** AuditLogsService.log() tự bắt lỗi, không làm hỏng chức năng tạo hồ sơ. */
  private logCreate(
    actor: CurrentUserContext,
    ipAddress: string | null,
    caseId: string | null,
    result: 'SUCCESS' | 'FAILED',
  ): Promise<void> {
    return this.auditLogs.log({
      user_id: actor.id,
      username: actor.username,
      case_id: caseId,
      action: 'CREATE',
      result,
      ip_address: ipAddress,
    });
  }
}
