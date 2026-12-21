import { randomUUID } from 'node:crypto';
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuthUserRecord, UserRecord } from '../users/users.types';
import { UsersService } from '../users/users.service';
import { verifyPassword } from '../users/password.util';
import { JwtPayload } from './auth.types';
import { LoginDto } from './login.dto';
import { TokenRevocationService } from './token-revocation.service';

export interface LoginResponse {
  access_token: string;
  user: UserRecord;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly auditLogsService: AuditLogsService,
    private readonly jwtService: JwtService,
    private readonly tokenRevocation: TokenRevocationService,
  ) {}

  async login(dto: LoginDto, ipAddress: string | null): Promise<LoginResponse> {
    const user = await this.usersService.findByUsername(dto.username);
    if (!user) {
      await this.recordFailedLogin(null, dto.username, ipAddress);
      this.logger.warn('Đăng nhập thất bại: không tìm thấy tài khoản');
      throw this.invalidCredentials();
    }

    const passwordMatches = await verifyPassword(dto.password, user.password_hash);
    if (!passwordMatches) {
      await this.recordFailedLogin(user, user.username, ipAddress);
      this.logger.warn('Đăng nhập thất bại: thông tin xác thực không hợp lệ');
      throw this.invalidCredentials();
    }

    if (!user.is_active) {
      await this.recordFailedLogin(user, user.username, ipAddress);
      this.logger.warn('Đăng nhập thất bại: tài khoản đã bị vô hiệu hóa');
      throw this.invalidCredentials();
    }

    const currentUser = await this.usersService.findById(user.id);
    if (!currentUser || !currentUser.is_active) {
      await this.recordFailedLogin(user, user.username, ipAddress);
      this.logger.warn('Đăng nhập thất bại: tài khoản không còn hoạt động');
      throw this.invalidCredentials();
    }

    const accessToken = await this.jwtService.signAsync({
      sub: currentUser.id,
      username: currentUser.username,
      jti: randomUUID(),
    });

    await this.auditLogsService.log({
      user_id: currentUser.id,
      username: currentUser.username,
      case_id: null,
      action: 'LOGIN',
      result: 'SUCCESS',
      ip_address: ipAddress,
    });

    return {
      access_token: accessToken,
      user: currentUser,
    };
  }

  /** Thu hồi token đang dùng rồi ghi nhật ký; các phiên đăng nhập khác của tài khoản vẫn dùng được. */
  async logout(
    user: CurrentUserContext,
    token: JwtPayload,
    ipAddress: string | null,
  ): Promise<{ message: string }> {
    await this.tokenRevocation.revoke(token);
    await this.auditLogsService.log({
      user_id: user.id,
      username: user.username,
      case_id: null,
      action: 'LOGOUT',
      result: 'SUCCESS',
      ip_address: ipAddress,
    });

    return { message: 'Đăng xuất thành công' };
  }

  async getCurrentUser(user: CurrentUserContext): Promise<UserRecord> {
    const currentUser = await this.usersService.findById(user.id);
    if (!currentUser || !currentUser.is_active) {
      throw new UnauthorizedException('Tài khoản không còn hoạt động');
    }
    return currentUser;
  }

  private async recordFailedLogin(
    user: AuthUserRecord | null,
    username: string,
    ipAddress: string | null,
  ): Promise<void> {
    await this.auditLogsService.log({
      user_id: user?.id ?? null,
      username: user?.username ?? username,
      case_id: null,
      action: 'LOGIN',
      result: 'FAILED',
      ip_address: ipAddress,
    });
  }

  private invalidCredentials(): UnauthorizedException {
    return new UnauthorizedException('Tên đăng nhập hoặc mật khẩu không đúng');
  }
}
