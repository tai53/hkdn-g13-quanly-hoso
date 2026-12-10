import { Module } from '@nestjs/common';
import { JwtModule, JwtSignOptions } from '@nestjs/jwt';
import { env } from '../../config/env';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { UsersCoreModule } from '../users/users-core.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';

@Module({
  imports: [
    UsersCoreModule,
    AuditLogsModule,
    JwtModule.register({
      global: true,
      secret: env.jwt.secret,
      signOptions: {
        algorithm: 'HS256',
        // env.ts đã kiểm tra định dạng (3600, 30m, 8h, 7d) nên ép kiểu an toàn.
        expiresIn: env.jwt.expiresIn as JwtSignOptions['expiresIn'],
      },
      verifyOptions: { algorithms: ['HS256'] },
    }),
  ],
  // Chưa đăng ký APP_GUARD: Guard chỉ áp dụng nơi nào gắn @UseGuards(JwtAuthGuard).
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard],
  exports: [JwtModule, JwtAuthGuard, UsersCoreModule],
})
export class AuthModule {}
