import { Module } from '@nestjs/common';
import { UsersCoreModule } from '../users/users-core.module';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuditLogsController } from './audit-logs.controller';
import { AuditLogsService } from './audit-logs.service';

@Module({
  imports: [UsersCoreModule],
  controllers: [AuditLogsController],
  providers: [AuditLogsService, JwtAuthGuard],
  exports: [AuditLogsService],
})
export class AuditLogsModule {}
