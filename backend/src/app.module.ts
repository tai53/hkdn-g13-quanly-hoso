import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { HealthModule } from './modules/health/health.module';
import { UsersModule } from './modules/users/users.module';
import { VuViecModule } from './modules/vu-viec/vu-viec.module';

// Module gốc: khi tạo module nghiệp vụ mới, thêm vào mảng imports.
@Module({
  imports: [
    DatabaseModule,
    HealthModule,
    AuditLogsModule,
    UsersModule,
    AuthModule,
    VuViecModule,
  ],
})
export class AppModule {}
