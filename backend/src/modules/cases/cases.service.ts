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

  /**
   * Lấy chi tiết hồ sơ theo UUID hoặc mã hồ sơ (code).
   * So sánh id dưới dạng text nên không cần ép kiểu uuid: chuỗi không phải UUID
   * (vd. HS-2026-0001) vẫn chạy được một câu SQL cố định, không ghép chuỗi điều kiện.
   */
  async findOne(idOrCode: string): Promise<CaseDetail> {
    const rows = await this.db.queryNamed<CaseRecord & { assignee_name: string | null }>(
      `SELECT c.*, u.full_name AS assignee_name
       FROM cases c
       LEFT JOIN users u ON c.assignee_id = u.id
       WHERE c.code = :key OR c.id::text = :key`,
      { key: idOrCode },
    );

    if (!rows.length) {
      throw new NotFoundException('Không tìm thấy hồ sơ vụ việc: ' + idOrCode);
    }

    const caseItem = rows[0];

    const [activities, attachments, subjects, vehicles] = await Promise.all([
      this.db.queryNamed<CaseActivity>(
        `SELECT ca.*, u.full_name AS actor_name
         FROM case_activities ca
         JOIN users u ON ca.actor_id = u.id
         WHERE ca.case_id = :case_id
         ORDER BY ca.created_at DESC`,
        { case_id: caseItem.id },
      ),
      this.db.queryNamed<Attachment>(
        `SELECT *
         FROM attachments
         WHERE case_id = :case_id AND is_removed = FALSE
         ORDER BY created_at DESC`,
        { case_id: caseItem.id },
      ),
      this.db.queryNamed<Subject>(
        `SELECT s.*, cs.role_in_case, cs.note
         FROM subjects s
         JOIN case_subjects cs ON s.id = cs.subject_id
         WHERE cs.case_id = :case_id
         ORDER BY cs.created_at DESC`,
        { case_id: caseItem.id },
      ),
      this.db.queryNamed<Vehicle>(
        `SELECT v.*, cv.note
         FROM vehicles v
         JOIN case_vehicles cv ON v.id = cv.vehicle_id
         WHERE cv.case_id = :case_id
         ORDER BY v.created_at DESC`,
        { case_id: caseItem.id },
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
