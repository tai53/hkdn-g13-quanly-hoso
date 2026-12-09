import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { QueryResultRow } from 'pg';
import { PermissionCode } from '../../common/types/permission-code.type';
import { DatabaseService } from '../../database/database.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { USER_UUID_REGEX } from './dto/user-dto.shared';
import { hashPassword } from './password.util';
import { AuthUserRecord, UserRecord } from './users.types';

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
  constructor(private readonly db: DatabaseService) {}

  /**
   * Tạo tài khoản người dùng mới, băm mật khẩu bằng bcryptjs và trả về UserRecord (không có password_hash).
   */
  async create(dto: CreateUserDto): Promise<UserRecord> {
    const username = dto.username.trim();
    const fullName = dto.full_name.trim();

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
      const nextUsername = dto.username.trim();
      if (nextUsername !== existing.username) {
        await this.assertUsernameAvailable(nextUsername, id);
      }
      setClauses.push(`username = ${addParam(nextUsername)}`);
    }

    if (dto.full_name !== undefined) {
      setClauses.push(`full_name = ${addParam(dto.full_name.trim())}`);
    }

    if (dto.role_id !== undefined) {
      await this.assertRoleExists(dto.role_id);
      setClauses.push(`role_id = ${addParam(dto.role_id)}::uuid`);
    }

    if (dto.is_active !== undefined) {
      setClauses.push(`is_active = ${addParam(dto.is_active)}`);
    }

    if (dto.password !== undefined) {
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
