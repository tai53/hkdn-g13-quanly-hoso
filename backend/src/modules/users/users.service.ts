import { Injectable } from '@nestjs/common';
import { QueryResultRow } from 'pg';
import { PermissionCode } from '../../common/types/permission-code.type';
import { DatabaseService } from '../../database/database.service';
import { AuthUserRecord, UserRecord } from './users.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface RawUserRow extends QueryResultRow {
  id: string;
  username: string;
  password_hash?: string;
  full_name: string;
  role_id: string;
  role_code: string;
  permissions: PermissionCode[] | null;
  is_active: boolean;
  created_at?: Date;
  updated_at?: Date;
}

@Injectable()
export class UsersService {
  constructor(private readonly db: DatabaseService) { }

  /**
   * Tìm tài khoản theo username kèm vai trò và danh sách quyền.
   * Trả về cả password_hash để module Auth kiểm tra mật khẩu (không đưa ra response/log).
   */
  async findByUsername(username: string): Promise<AuthUserRecord | null> {
    if (typeof username !== 'string' || username.length === 0) {
      return null;
    }

    const row = await this.findOneWithPermissions(
      'u.username = $1',
      username,
      'u.password_hash',
    );
    if (!row || typeof row.password_hash !== 'string') {
      return null;
    }

    return {
      id: row.id,
      username: row.username,
      password_hash: row.password_hash,
      full_name: row.full_name,
      role_id: row.role_id,
      role_code: row.role_code,
      permissions: Array.isArray(row.permissions) ? row.permissions : [],
      is_active: row.is_active,
    };
  }

  /**
   * Tìm tài khoản theo UUID kèm vai trò và danh sách quyền (không trả password_hash).
   */
  async findById(id: string): Promise<UserRecord | null> {
    if (typeof id !== 'string' || !UUID_REGEX.test(id)) {
      return null;
    }

    const row = await this.findOneWithPermissions(
      'u.id = $1::uuid',
      id,
      'u.created_at, u.updated_at',
    );
    if (!row || !row.created_at || !row.updated_at) {
      return null;
    }

    return {
      id: row.id,
      username: row.username,
      full_name: row.full_name,
      role_id: row.role_id,
      role_code: row.role_code,
      permissions: Array.isArray(row.permissions) ? row.permissions : [],
      is_active: row.is_active,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  private async findOneWithPermissions(
    whereClause: string,
    param: string,
    extraColumns: string,
  ): Promise<RawUserRow | null> {
    const rows = await this.db.query<RawUserRow>(
      `SELECT
         u.id,
         u.username,
         u.full_name,
         u.role_id,
         r.code AS role_code,
         u.is_active,
         ${extraColumns},
         COALESCE(
           ARRAY_AGG(DISTINCT p.code ORDER BY p.code) FILTER (WHERE p.code IS NOT NULL),
           ARRAY[]::VARCHAR[]
         ) AS permissions
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       LEFT JOIN permissions p ON p.id = rp.permission_id
       WHERE ${whereClause}
       GROUP BY u.id, r.code`,
      [param],
    );

    return rows[0] ?? null;
  }
}
