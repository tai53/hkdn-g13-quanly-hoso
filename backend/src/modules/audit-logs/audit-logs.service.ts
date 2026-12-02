import { Injectable, Logger } from '@nestjs/common';
import { AuditLogInput } from './audit-logs.types';

@Injectable()
export class AuditLogsService {
  private readonly logger = new Logger(AuditLogsService.name);

  async log(input: AuditLogInput): Promise<void> {
    try {
      const truncatedInput: AuditLogInput = {
        ...input,
        username: input.username?.slice(0, 50) ?? null,
        ip_address: input.ip_address?.slice(0, 45) ?? null,
      };
      // TODO(STUB): G13-054 thay bằng insert DB thật
      this.logger.log(JSON.stringify(truncatedInput));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Không thể ghi audit log: ${message}`);
    }
  }
}
