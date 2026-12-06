
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { AuditLogInput } from './audit-logs.types';

@Injectable()
export class AuditLogsService {
  private readonly logger = new Logger(AuditLogsService.name);

  constructor(private readonly db: DatabaseService) {}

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
      const allowedActions = [
        'LOGIN',
        'LOGOUT',
        'CREATE',
        'UPDATE',
        'DEACTIVATE',
        'VIEW',
      ];

      if (!allowedActions.includes(input.action)) {
        this.logger.error(
          'Không thể ghi audit log: action không hợp lệ.',
        );
        return;
      }

      if (
        input.result !== 'SUCCESS' &&
        input.result !== 'FAILED'
      ) {
        this.logger.error(
          'Không thể ghi audit log: result không hợp lệ.',
        );
        return;
      }

      const username = this.truncate(input.username, 50);
      const ipAddress = this.truncate(input.ip_address, 45);

      await this.db.query(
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
}
