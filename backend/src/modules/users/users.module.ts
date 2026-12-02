import { Module } from '@nestjs/common';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { UsersService } from './users.service';

@Module({
  imports: [AuditLogsModule],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
