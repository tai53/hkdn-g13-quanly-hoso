import { createParamDecorator, CustomDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { PermissionCode } from '../../common/types/permission-code.type';
import { AuthenticatedRequest } from './auth.types';

export const PERMISSIONS_KEY = 'permissions';
export const IS_PUBLIC_KEY = 'isPublic';

const STUB_CURRENT_USER: CurrentUserContext = {
  id: '33333333-3333-3333-3333-333333333301',
  username: 'tiepnhan01',
  full_name: 'Nguyễn Văn An',
  role_id: '11111111-1111-1111-1111-111111111101',
  role_code: 'INTAKE_OFFICER',
  permissions: ['CASE_CREATE', 'CASE_VIEW'],
};

/**
 * Lấy người dùng đã xác thực do JwtAuthGuard gắn vào request.user.
 * Route chưa gắn Guard thì tạm trả user cứng (STUB) để các module đang phát triển vẫn chạy được.
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): CurrentUserContext => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (request.user) {
      return request.user;
    }
    return { ...STUB_CURRENT_USER, permissions: [...STUB_CURRENT_USER.permissions] };
  },
);

export function RequirePermissions(...codes: PermissionCode[]): CustomDecorator<string> {
  return SetMetadata(PERMISSIONS_KEY, codes);
}

export function Public(): CustomDecorator<string> {
  return SetMetadata(IS_PUBLIC_KEY, true);
}
