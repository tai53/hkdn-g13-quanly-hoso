import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { isUUID } from 'class-validator';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { PermissionCode } from '../../common/types/permission-code.type';
import { UsersService } from '../users/users.service';
import { UserRecord } from '../users/users.types';
import { IS_PUBLIC_KEY, PERMISSIONS_KEY } from './auth.decorators';
import { AuthenticatedRequest, JwtPayload } from './auth.types';
import { TokenRevocationService } from './token-revocation.service';

/**
 * Guard xác thực + phân quyền (G13-052).
 *
 * Thứ tự kiểm tra:
 *   1. Route có @Public() → cho qua, không cần token.
 *   2. Header "Authorization: Bearer <token>" → thiếu/sai định dạng: 401.
 *   3. Xác minh chữ ký và hạn token bằng JWT_SECRET → sai/hết hạn: 401.
 *   4. Token đã bị thu hồi khi đăng xuất (G13-078) → 401.
 *   5. Tải lại tài khoản từ DB theo payload.sub → không còn tồn tại hoặc bị khóa (is_active = false): 401.
 *   6. So quyền với @RequirePermissions(...) (phải có ĐỦ tất cả mã quyền) → thiếu: 403.
 * Qua hết: gắn CurrentUserContext vào request.user để @CurrentUser() đọc,
 * và nội dung token vào request.token để POST /auth/logout thu hồi đúng token đang dùng.
 *
 * Đã đăng ký toàn cục bằng APP_GUARD trong AuthModule.
 * Route công khai phải khai báo @Public().
 * Route nghiệp vụ khai báo @RequirePermissions(...) theo quyền yêu cầu.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
    private readonly tokenRevocation: TokenRevocationService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.isPublicRoute(context)) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractBearerToken(request);
    const payload = await this.verifyToken(token);
    await this.assertNotRevoked(payload);
    const user = await this.loadActiveUser(payload.sub);
    this.assertHasPermissions(user, this.getRequiredPermissions(context));

    request.user = this.toCurrentUser(user);
    request.token = payload;
    return true;
  }

  // ---- Đọc metadata của route ----

  private isPublicRoute(context: ExecutionContext): boolean {
    return this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()]) === true;
  }

  /** Quyền khai báo ở handler ghi đè quyền khai báo ở class. Không khai báo → [] (chỉ cần đăng nhập). */
  private getRequiredPermissions(context: ExecutionContext): PermissionCode[] {
    return (
      this.reflector.getAllAndOverride<PermissionCode[] | undefined>(PERMISSIONS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? []
    );
  }

  // ---- Bước 1: token ----

  /** Lấy token từ header "Authorization: Bearer <token>"; thiếu hoặc sai định dạng → 401. */
  private extractBearerToken(request: AuthenticatedRequest): string {
    const header = request.headers?.authorization;
    const [scheme, token, ...rest] = typeof header === 'string' ? header.trim().split(/\s+/) : [];
    if (scheme?.toLowerCase() !== 'bearer' || !token || rest.length) {
      throw new UnauthorizedException('Chưa đăng nhập hoặc thiếu token');
    }
    return token;
  }

  private async verifyToken(token: string): Promise<JwtPayload> {
    let payload: Partial<JwtPayload>;
    try {
      // Secret và thuật toán lấy từ JwtModule.register trong AuthModule.
      payload = await this.jwtService.verifyAsync<JwtPayload>(token);
    } catch (err) {
      const name = (err as { name?: string })?.name;
      throw new UnauthorizedException(
        name === 'TokenExpiredError' ? 'Phiên đăng nhập đã hết hạn' : 'Token không hợp lệ',
      );
    }
    // Thiếu jti (token cấp trước G13-078) thì không thể thu hồi được nên cũng từ chối: đăng nhập lại để lấy token mới.
    if (typeof payload?.sub !== 'string' || payload.sub.length === 0 || !isUUID(payload.jti)) {
      throw new UnauthorizedException('Token không hợp lệ');
    }
    return payload as JwtPayload;
  }

  /** Token đã đăng xuất → 401, dù chữ ký và hạn vẫn hợp lệ. */
  private async assertNotRevoked(payload: JwtPayload): Promise<void> {
    if (await this.tokenRevocation.isRevoked(payload.jti)) {
      throw new UnauthorizedException('Phiên đăng nhập đã kết thúc, vui lòng đăng nhập lại');
    }
  }

  // ---- Bước 2: tài khoản ----

  /** Tải lại tài khoản từ DB (trạng thái và quyền mới nhất); không tồn tại hoặc bị khóa → 401. */
  private async loadActiveUser(userId: string): Promise<UserRecord> {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('Tài khoản không tồn tại');
    }
    if (!user.is_active) {
      throw new UnauthorizedException('Tài khoản đã bị khóa');
    }
    return user;
  }

  // ---- Bước 3: quyền ----

  /** Phải có ĐỦ tất cả mã quyền yêu cầu; thiếu → 403. */
  private assertHasPermissions(user: UserRecord, required: PermissionCode[]): void {
    const hasAll = required.every((code) => user.permissions.includes(code));
    if (!hasAll) {
      throw new ForbiddenException('Bạn không có quyền thực hiện chức năng này');
    }
  }

  private toCurrentUser(user: UserRecord): CurrentUserContext {
    return {
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      role_id: user.role_id,
      role_code: user.role_code,
      permissions: [...user.permissions],
    };
  }
}
