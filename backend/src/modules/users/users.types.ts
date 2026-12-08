import { PermissionCode } from '../../common/types/permission-code.type';

export interface AuthUserRecord {
  id: string;
  username: string;
  password_hash: string;
  full_name: string;
  role_id: string;
  role_code: string;
  permissions: PermissionCode[];
  is_active: boolean;
}

export interface UserRecord {
  id: string;
  username: string;
  full_name: string;
  role_id: string;
  role_code: string;
  permissions: PermissionCode[];
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface RoleRecord {
  id: string;
  code: string;
  name: string;
  description: string | null;
  permissions: PermissionCode[];
}
