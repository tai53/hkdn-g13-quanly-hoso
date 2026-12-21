import { Module } from '@nestjs/common';
import { JwtModule, JwtSignOptions } from '@nestjs/jwt';
import { env } from '../../config/env';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { UsersCoreModule } from '../users/users-core.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { TokenRevocationService } from './token-revocation.service';
import { APP_GUARD } from '@nestjs/core';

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
    // Đăng ký JwtAuthGuard toàn cục.
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenRevocationService,
    JwtAuthGuard,
    {
      provide: APP_GUARD,
      useExisting: JwtAuthGuard,
    },
  ],
  exports: [JwtModule, JwtAuthGuard, TokenRevocationService, UsersCoreModule],
})
export class AuthModule {}