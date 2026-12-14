import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { QueryResultRow } from 'pg';
import { PermissionCode } from '../../common/types/permission-code.type';
import { PageResponse } from '../../common/types/page-response.interface';
import { DatabaseService } from '../../database/database.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { USER_UUID_REGEX } from './dto/user-dto.shared';
import { hashPassword } from './password.util';
import { UsersQueryDto } from './users-query.dto';
import { AuthUserRecord, RoleRecord, UserRecord } from './users.types';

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
  constructor(private readonly db: DatabaseService) {}

  /**
   * Tạo tài khoản người dùng mới, băm mật khẩu bằng bcryptjs và trả về UserRecord (không có password_hash).
   */
  async create(dto: CreateUserDto): Promise<UserRecord> {
    const username = this.requireNonEmptyString(dto.username, 'username');
    const fullName = this.requireNonEmptyString(dto.full_name, 'full_name');

    await this.assertRoleExists(dto.role_id);
    await this.assertUsernameAvailable(username);

    const passwordHash = await hashPassword(dto.password);
    const isActive = dto.is_active ?? true;

    let insertedRows: Array<{ id: string }>;
    try {
      insertedRows = await this.db.query<{ id: string }>(
        `INSERT INTO users (username, password_hash, full_name, role_id, is_active)
         VALUES ($1, $2, $3, $4::uuid, $5)
         RETURNING id`,
        [username, passwordHash, fullName, dto.role_id, isActive],
      );
    } catch (error: unknown) {
      this.rethrowConflictIfDuplicateUsername(error);
      throw error;
    }

    const created = await this.findById(insertedRows[0].id);
    if (!created) {
      throw new NotFoundException('Không tìm thấy tài khoản vừa tạo');
    }
    return created;
  }

  /**
   * Cập nhật thông tin tài khoản theo UUID, hỗ trợ đổi vai trò, trạng thái, họ tên, mật khẩu hoặc username.
   */
  async update(id: string, dto: UpdateUserDto): Promise<UserRecord> {
    if (typeof id !== 'string' || !USER_UUID_REGEX.test(id)) {
      throw new BadRequestException('id phải là UUID hợp lệ');
    }

    const existing = await this.findById(id);
    if (!existing) {
      throw new NotFoundException('Không tìm thấy tài khoản');
    }

    const setClauses: string[] = [];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (dto.username !== undefined) {
      const nextUsername = this.requireNonEmptyString(dto.username, 'username');
      if (nextUsername !== existing.username) {
        await this.assertUsernameAvailable(nextUsername, id);
      }
      setClauses.push(`username = ${addParam(nextUsername)}`);
    }

    if (dto.full_name !== undefined) {
      const nextFullName = this.requireNonEmptyString(dto.full_name, 'full_name');
      setClauses.push(`full_name = ${addParam(nextFullName)}`);
    }

    if (dto.role_id !== undefined) {
      if (typeof dto.role_id !== 'string' || !USER_UUID_REGEX.test(dto.role_id)) {
        throw new BadRequestException('role_id phải là UUID hợp lệ');
      }
      await this.assertRoleExists(dto.role_id);
      setClauses.push(`role_id = ${addParam(dto.role_id)}::uuid`);
    }

    if (dto.is_active !== undefined) {
      if (typeof dto.is_active !== 'boolean') {
        throw new BadRequestException('is_active phải là kiểu boolean');
      }
      setClauses.push(`is_active = ${addParam(dto.is_active)}`);
    }

    if (dto.password !== undefined) {
      if (typeof dto.password !== 'string' || dto.password.length === 0) {
        throw new BadRequestException('password không được để trống');
      }
      const passwordHash = await hashPassword(dto.password);
      setClauses.push(`password_hash = ${addParam(passwordHash)}`);
    }

    if (setClauses.length === 0) {
      throw new BadRequestException('Cần cung cấp ít nhất một trường để cập nhật');
    }

    setClauses.push('updated_at = NOW()');
    const idPlaceholder = addParam(id);

    try {
      await this.db.query(
        `UPDATE users
         SET ${setClauses.join(', ')}
         WHERE id = ${idPlaceholder}::uuid`,
        params,
      );
    } catch (error: unknown) {
      this.rethrowConflictIfDuplicateUsername(error);
      throw error;
    }

    const updated = await this.findById(id);
    if (!updated) {
      throw new NotFoundException('Không tìm thấy tài khoản');
    }
    return updated;
  }

  /**
   * Vô hiệu hóa hoặc kích hoạt lại tài khoản theo UUID.
   */
  updateStatus(id: string, isActive: boolean): Promise<UserRecord> {
    return this.update(id, { is_active: isActive });
  }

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
    if (typeof id !== 'string' || !USER_UUID_REGEX.test(id)) {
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

  private requireNonEmptyString(value: unknown, fieldName: string): string {
    if (typeof value !== 'string') {
      throw new BadRequestException(`${fieldName} phải là chuỗi`);
    }
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      throw new BadRequestException(`${fieldName} không được để trống`);
    }
    return trimmed;
  }

  private async assertRoleExists(roleId: string): Promise<void> {
    const roles = await this.db.query<{ id: string }>(
      `SELECT id FROM roles WHERE id = $1::uuid`,
      [roleId],
    );
    if (roles.length === 0) {
      throw new BadRequestException('Vai trò (role_id) không tồn tại');
    }
  }

  private async assertUsernameAvailable(username: string, excludeUserId?: string): Promise<void> {
    const rows = excludeUserId
      ? await this.db.query<{ id: string }>(
          `SELECT id FROM users WHERE username = $1 AND id <> $2::uuid`,
          [username, excludeUserId],
        )
      : await this.db.query<{ id: string }>(
          `SELECT id FROM users WHERE username = $1`,
          [username],
        );

    if (rows.length > 0) {
      throw new ConflictException('Tên đăng nhập đã tồn tại');
    }
  }

  private rethrowConflictIfDuplicateUsername(error: unknown): void {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? (error as { code?: unknown }).code
        : undefined;
    if (code === '23505') {
      throw new ConflictException('Tên đăng nhập đã tồn tại');
    }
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
