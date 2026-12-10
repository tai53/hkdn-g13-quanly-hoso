import {
  createParamDecorator,
  CustomDecorator,
  ExecutionContext,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { PermissionCode } from '../../common/types/permission-code.type';
import { AuthenticatedRequest } from './auth.types';

export const PERMISSIONS_KEY = 'permissions';
export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Lấy người dùng đã xác thực do JwtAuthGuard gắn vào request.user.
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): CurrentUserContext => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) {
      throw new UnauthorizedException('Chưa đăng nhập');
    }
    return request.user;
  },
);

export function RequirePermissions(...codes: PermissionCode[]): CustomDecorator<string> {
  return SetMetadata(PERMISSIONS_KEY, codes);
}

export function Public(): CustomDecorator<string> {
  return SetMetadata(IS_PUBLIC_KEY, true);
}
