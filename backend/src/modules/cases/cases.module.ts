import { Module } from '@nestjs/common';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { AuthModule } from '../auth/auth.module';
import { CasesController } from './cases.controller';
import { CasesService } from './cases.service';

@Module({
  imports: [AuditLogsModule, AuthModule],
  controllers: [CasesController],
  providers: [CasesService],
})
export class CasesModule {}
