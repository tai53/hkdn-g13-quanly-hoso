import { Injectable } from '@nestjs/common';
import { PermissionCode } from '../../common/types/permission-code.type';
import { AuthUserRecord, UserRecord } from './users.types';

const STUB_PERMISSIONS: PermissionCode[] = ['CASE_CREATE', 'CASE_VIEW'];
const STUB_USER_ID = '33333333-3333-3333-3333-333333333301';

@Injectable()
export class UsersService {
  async findByUsername(username: string): Promise<AuthUserRecord | null> {
    // TODO(STUB): G13-050 thay bằng query DB thật
    if (username !== 'tiepnhan01') {
      return null;
    }

    return {
      id: STUB_USER_ID,
      username: 'tiepnhan01',
      password_hash: 'TODO(STUB)',
      full_name: 'Nguyễn Văn An',
      role_id: '11111111-1111-1111-1111-111111111101',
      role_code: 'INTAKE_OFFICER',
      permissions: [...STUB_PERMISSIONS],
      is_active: true,
    };
  }

  async findById(id: string): Promise<UserRecord | null> {
    // TODO(STUB): G13-050 thay bằng query DB thật
    if (id !== STUB_USER_ID) {
      return null;
    }

    const now = new Date(0);
    return {
      id: STUB_USER_ID,
      username: 'tiepnhan01',
      full_name: 'Nguyễn Văn An',
      role_id: '11111111-1111-1111-1111-111111111101',
      role_code: 'INTAKE_OFFICER',
      permissions: [...STUB_PERMISSIONS],
      is_active: true,
      created_at: now,
      updated_at: now,
    };
  }
}
