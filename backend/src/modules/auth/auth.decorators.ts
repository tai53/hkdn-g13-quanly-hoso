import { createParamDecorator, CustomDecorator, SetMetadata } from '@nestjs/common';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { PermissionCode } from '../../common/types/permission-code.type';

const PERMISSIONS_KEY = 'permissions';
const IS_PUBLIC_KEY = 'isPublic';

const STUB_CURRENT_USER: CurrentUserContext = {
  id: '33333333-3333-3333-3333-333333333301',
  username: 'tiepnhan01',
  full_name: 'Nguyễn Văn An',
  role_id: '11111111-1111-1111-1111-111111111101',
  role_code: 'INTAKE_OFFICER',
  permissions: ['CASE_CREATE', 'CASE_VIEW'],
};

export const CurrentUser = createParamDecorator(
  (): CurrentUserContext => {
    // TODO(STUB): G13-052 bỏ user cứng khi bật Guard
    return { ...STUB_CURRENT_USER, permissions: [...STUB_CURRENT_USER.permissions] };
  },
);

export function RequirePermissions(...codes: PermissionCode[]): CustomDecorator<string> {
  return SetMetadata(PERMISSIONS_KEY, codes);
}

export function Public(): CustomDecorator<string> {
  return SetMetadata(IS_PUBLIC_KEY, true);
}
