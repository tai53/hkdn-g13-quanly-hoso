import { Injectable } from '@nestjs/common';
import { QueryResultRow } from 'pg';
import { PermissionCode } from '../../common/types/permission-code.type';
import { PageResponse } from '../../common/types/page-response.interface';
import { DatabaseService } from '../../database/database.service';
import { UsersQueryDto } from './users-query.dto';
import { AuthUserRecord, RoleRecord, UserRecord } from './users.types';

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

interface RawRoleRow extends QueryResultRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  permissions: PermissionCode[] | null;
}

interface RawListedUserRow extends RawUserRow {
  created_at: Date;
  updated_at: Date;
}

@Injectable()
export class UsersService {
  constructor(private readonly db: DatabaseService) { }

  async findAll(query: UsersQueryDto): Promise<PageResponse<UserRecord>> {
    const conditions: string[] = [];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    const search = query.search?.trim() || query.q?.trim();
    if (search) {
      const searchParam = addParam(`%${search}%`);
      conditions.push(
        `(u.username ILIKE ${searchParam} OR u.full_name ILIKE ${searchParam})`,
      );
    }
    if (query.role_id) {
      conditions.push(`u.role_id = ${addParam(query.role_id)}::uuid`);
    }
    if (query.role_code) {
      conditions.push(`r.code = ${addParam(query.role_code)}`);
    }
    if (query.is_active !== undefined) {
      conditions.push(`u.is_active = ${addParam(query.is_active === 'true')}`);
    }

    const whereClause = conditions.length > 0
      ? `WHERE ${conditions.join(' AND ')}`
      : '';
    const countRows = await this.db.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
       FROM users u
       JOIN roles r ON r.id = u.role_id
       ${whereClause}`,
      params,
    );

    const page = query.page;
    const limit = query.limit;
    const offset = (page - 1) * limit;
    const listParams = [...params, limit, offset];
    const rows = await this.db.query<RawListedUserRow>(
      `SELECT
         u.id,
         u.username,
         u.full_name,
         u.role_id,
         r.code AS role_code,
         u.is_active,
         u.created_at,
         u.updated_at,
         COALESCE(
           ARRAY_AGG(DISTINCT p.code ORDER BY p.code) FILTER (WHERE p.code IS NOT NULL),
           ARRAY[]::VARCHAR[]
         ) AS permissions
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       LEFT JOIN permissions p ON p.id = rp.permission_id
       ${whereClause}
       GROUP BY u.id, r.code
       ORDER BY u.username, u.id
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      listParams,
    );

    return {
      items: rows.map((row) => ({
        id: row.id,
        username: row.username,
        full_name: row.full_name,
        role_id: row.role_id,
        role_code: row.role_code,
        permissions: Array.isArray(row.permissions) ? row.permissions : [],
        is_active: row.is_active,
        created_at: row.created_at,
        updated_at: row.updated_at,
      })),
      total: countRows[0]?.total ?? 0,
      page,
      limit,
    };
  }

  async findRoles(): Promise<RoleRecord[]> {
    const rows = await this.db.query<RawRoleRow>(
      `SELECT
         r.id,
         r.code,
         r.name,
         r.description,
         COALESCE(
           ARRAY_AGG(DISTINCT p.code ORDER BY p.code) FILTER (WHERE p.code IS NOT NULL),
           ARRAY[]::VARCHAR[]
         ) AS permissions
       FROM roles r
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       LEFT JOIN permissions p ON p.id = rp.permission_id
       GROUP BY r.id
       ORDER BY r.code`,
    );

    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      description: row.description,
      permissions: Array.isArray(row.permissions) ? row.permissions : [],
    }));
  }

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
