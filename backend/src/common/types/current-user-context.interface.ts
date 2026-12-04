import { PermissionCode } from './permission-code.type';

export interface CurrentUserContext {
  id: string;
  username: string;
  full_name: string;
  role_id: string;
  role_code: string;
  permissions: PermissionCode[];
}
