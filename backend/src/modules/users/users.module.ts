import { Module } from '@nestjs/common';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { AuthModule } from '../auth/auth.module';
import { RolesController } from './roles.controller';
import { UsersController } from './users.controller';
import { UsersCoreModule } from './users-core.module';

@Module({
  imports: [AuditLogsModule, AuthModule, UsersCoreModule],
  controllers: [UsersController, RolesController],
  exports: [UsersCoreModule],
})
export class UsersModule {}
