
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PageResponse } from '../../common/types/page-response.interface';
import { DatabaseService, DatabaseTransaction } from '../../database/database.service';
import { AuditLogsQueryDto } from './audit-logs-query.dto';
import { AUDIT_ACTIONS, AUDIT_RESULTS, AuditAction, AuditLogInput, AuditResult } from './audit-logs.types';

export interface AuditLogRecord {
  id: string;
  user_id: string | null;
  username: string | null;
  user_full_name: string | null;
  case_id: string | null;
  case_code: string | null;
  action: AuditAction;
  result: AuditResult;
  ip_address: string | null;
  created_at: Date;
}

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const SEARCH_CONDITIONS = `
  (:account::text IS NULL OR al.username ILIKE :account OR u.username ILIKE :account OR u.full_name ILIKE :account)
  AND (:user_id::uuid IS NULL OR al.user_id = :user_id::uuid)
  AND (:action::text IS NULL OR al.action = :action)
  AND (:case_id::uuid IS NULL OR al.case_id = :case_id::uuid)
  AND (:result::text IS NULL OR al.result = :result)
  AND (:from_ts::timestamptz IS NULL OR al.created_at >= :from_ts::timestamptz)
  AND (:from_date::date IS NULL OR al.created_at >= :from_date::date)
  AND (:to_ts::timestamptz IS NULL OR al.created_at <= :to_ts::timestamptz)
  AND (:to_date::date IS NULL OR al.created_at < :to_date::date + INTERVAL '1 day')`;

@Injectable()
export class AuditLogsService {
  private readonly logger = new Logger(AuditLogsService.name);

  constructor(private readonly db: DatabaseService) {}

  async findAll(query: AuditLogsQueryDto): Promise<PageResponse<AuditLogRecord>> {
    if (query.from && query.to) {
      const fromTime = Date.parse(query.from);
      const toTime = Date.parse(query.to) + (DATE_ONLY_REGEX.test(query.to) ? 86_400_000 : 0);
      if (fromTime > toTime) {
        throw new BadRequestException('from phải nhỏ hơn hoặc bằng to');
      }
    }

    const account = query.account?.trim();
    const params = {
      account: account ? `%${account.replace(/[\\%_]/g, (char) => `\\${char}`)}%` : null,
      user_id: query.user_id ?? null,
      action: query.action ?? null,
      case_id: query.case_id ?? null,
      result: query.result ?? null,
      from_ts: query.from && !DATE_ONLY_REGEX.test(query.from) ? query.from : null,
      from_date: query.from && DATE_ONLY_REGEX.test(query.from) ? query.from : null,
      to_ts: query.to && !DATE_ONLY_REGEX.test(query.to) ? query.to : null,
      to_date: query.to && DATE_ONLY_REGEX.test(query.to) ? query.to : null,
    };

    const [countRows, items] = await Promise.all([
      this.db.queryNamed<{ total: number }>(
        `SELECT COUNT(*)::int AS total
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.user_id
         WHERE ${SEARCH_CONDITIONS}`,
        params,
      ),
      this.db.queryNamed<AuditLogRecord>(
        `SELECT al.id, al.user_id, al.username, u.full_name AS user_full_name,
                al.case_id, c.code AS case_code, al.action, al.result,
                al.ip_address, al.created_at
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.user_id
         LEFT JOIN cases c ON c.id = al.case_id
         WHERE ${SEARCH_CONDITIONS}
         ORDER BY al.created_at DESC, al.id DESC
         LIMIT :limit OFFSET :offset`,
        { ...params, limit: query.limit, offset: (query.page - 1) * query.limit },
      ),
    ]);

    return { items, total: countRows[0]?.total ?? 0, page: query.page, limit: query.limit };
  }

  private truncate(
    value: string | null,
    maxLength: number,
  ): string | null {
    if (value === null) {
      return null;
    }

    if (typeof value !== 'string') {
      throw new TypeError('Invalid audit text value');
    }

    return Array.from(value)
      .slice(0, maxLength)
      .join('');
  }

  async log(input: AuditLogInput): Promise<void> {
    try {
      if (!AUDIT_ACTIONS.includes(input.action)) {
        this.logger.error(
          'Không thể ghi audit log: action không hợp lệ.',
        );
        return;
      }

      if (!AUDIT_RESULTS.includes(input.result)) {
        this.logger.error(
          'Không thể ghi audit log: result không hợp lệ.',
        );
        return;
      }

      await this.insertLog(this.db, input);
    } catch (error: unknown) {
      const sqlState =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        typeof error.code === 'string' &&
        /^[0-9A-Z]{5}$/.test(error.code)
          ? error.code
          : null;

      this.logger.error(
        sqlState
          ? `Không thể ghi audit log (mã lỗi: ${sqlState}).`
          : 'Không thể ghi audit log.',
      );
    }
  }

  /** G13-096: ghi audit trên connection hiện tại; lỗi phải làm rollback transaction. */
  async logInTransaction(tx: DatabaseTransaction, input: AuditLogInput): Promise<void> {
    if (!AUDIT_ACTIONS.includes(input.action) || !AUDIT_RESULTS.includes(input.result)) {
      throw new TypeError('Invalid transactional audit action or result');
    }
    await this.insertLog(tx, input);
  }

  private async insertLog(writer: Pick<DatabaseService, 'query'>, input: AuditLogInput): Promise<void> {
    const username = this.truncate(input.username, 50);
    const ipAddress = this.truncate(input.ip_address, 45);

    await writer.query(
      `INSERT INTO audit_logs (
        user_id,
        username,
        case_id,
        action,
        result,
        ip_address
      )
      VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        input.user_id,
        username,
        input.case_id,
        input.action,
        input.result,
        ipAddress,
      ],
    );
  }
}
