import * as assert from 'node:assert/strict';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, it } from 'node:test';
import { DatabaseService } from '../../database/database.service';
import { UsersService } from './users.service';
import { UsersQueryDto } from './users-query.dto';

function createMockDb(rows: unknown[] = []): {
  db: DatabaseService;
  calls: Array<{ sql: string; params?: unknown[] }>;
} {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const db = {
    async query(sql: string, params?: unknown[]) {
      calls.push({ sql, params });
      return rows;
    },
  } as unknown as DatabaseService;
  return { db, calls };
}

describe('UsersService (unit)', () => {
  it('validates inherited pagination and user filters', async () => {
    const validQuery = plainToInstance(UsersQueryDto, {
      page: '2',
      limit: '100',
      is_active: 'false',
    });
    const invalidQuery = plainToInstance(UsersQueryDto, {
      page: '0',
      limit: '101',
      is_active: 'yes',
    });

    assert.equal(validQuery.page, 2);
    assert.equal(validQuery.limit, 100);
    assert.equal((await validate(validQuery)).length, 0);
    assert.ok((await validate(invalidQuery)).length > 0);
  });

  it('findAll filters and paginates without selecting password_hash', async () => {
    const now = new Date('2026-12-04T00:00:00.000Z');
    const calls: Array<{ sql: string; params?: unknown[] }> = [];
    const db = {
      async query(sql: string, params?: unknown[]) {
        calls.push({ sql, params });
        if (sql.includes('COUNT(*)')) {
          return [{ total: 1 }];
        }
        return [{
          id: '33333333-3333-3333-3333-333333333302',
          username: 'xuly01',
          full_name: 'Trần Minh Tâm',
          role_id: '11111111-1111-1111-1111-111111111102',
          role_code: 'CASE_OFFICER',
          permissions: null,
          is_active: false,
          created_at: now,
          updated_at: now,
        }];
      },
    } as unknown as DatabaseService;
    const service = new UsersService(db);
    const query = Object.assign(new UsersQueryDto(), {
      page: 2,
      limit: 5,
      search: 'Tâm',
      role_id: '11111111-1111-1111-1111-111111111102',
      role_code: 'CASE_OFFICER',
      is_active: 'false' as const,
    });

    const result = await service.findAll(query);

    assert.deepEqual(result, {
      items: [{
        id: '33333333-3333-3333-3333-333333333302',
        username: 'xuly01',
        full_name: 'Trần Minh Tâm',
        role_id: '11111111-1111-1111-1111-111111111102',
        role_code: 'CASE_OFFICER',
        permissions: [],
        is_active: false,
        created_at: now,
        updated_at: now,
      }],
      total: 1,
      page: 2,
      limit: 5,
    });
    assert.equal(calls.length, 2);
    assert.match(calls[0].sql, /username ILIKE .*full_name ILIKE/i);
    assert.match(calls[0].sql, /u\.role_id = .*r\.code = .*u\.is_active =/i);
    assert.doesNotMatch(calls[1].sql, /password_hash/i);
    assert.deepEqual(calls[0].params, [
      '%Tâm%',
      '11111111-1111-1111-1111-111111111102',
      'CASE_OFFICER',
      false,
    ]);
    assert.deepEqual(calls[1].params, [
      '%Tâm%',
      '11111111-1111-1111-1111-111111111102',
      'CASE_OFFICER',
      false,
      5,
      5,
    ]);
  });

  it('findAll supports q as a search alias and returns an empty page', async () => {
    const calls: Array<{ sql: string; params?: unknown[] }> = [];
    const db = {
      async query(sql: string, params?: unknown[]) {
        calls.push({ sql, params });
        return sql.includes('COUNT(*)') ? [{ total: 0 }] : [];
      },
    } as unknown as DatabaseService;
    const service = new UsersService(db);
    const query = Object.assign(new UsersQueryDto(), { q: 'admin' });

    assert.deepEqual(await service.findAll(query), {
      items: [],
      total: 0,
      page: 1,
      limit: 10,
    });
    assert.deepEqual(calls[0].params, ['%admin%']);
    assert.deepEqual(calls[1].params, ['%admin%', 10, 0]);
  });

  it('findRoles returns role metadata and permissions without null arrays', async () => {
    const db = {
      async query(sql: string) {
        assert.match(sql, /FROM roles r/);
        assert.match(sql, /role_permissions/);
        assert.match(sql, /permissions/);
        return [{
          id: '11111111-1111-1111-1111-111111111104',
          code: 'SYSTEM_ADMIN',
          name: 'Quản trị hệ thống',
          description: null,
          permissions: null,
        }];
      },
    } as unknown as DatabaseService;
    const service = new UsersService(db);

    assert.deepEqual(await service.findRoles(), [{
      id: '11111111-1111-1111-1111-111111111104',
      code: 'SYSTEM_ADMIN',
      name: 'Quản trị hệ thống',
      description: null,
      permissions: [],
    }]);
  });

  it('findByUsername trả về AuthUserRecord kèm password_hash, role_code và permissions', async () => {
    const { db, calls } = createMockDb([
      {
        id: '33333333-3333-3333-3333-333333333301',
        username: 'tiepnhan01',
        password_hash: '$2b$10$hash',
        full_name: 'Nguyễn Văn An',
        role_id: '11111111-1111-1111-1111-111111111101',
        role_code: 'INTAKE_OFFICER',
        permissions: ['CASE_CREATE', 'CASE_VIEW'],
        is_active: true,
      },
    ]);
    const service = new UsersService(db);

    const user = await service.findByUsername('tiepnhan01');

    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].params, ['tiepnhan01']);
    assert.deepEqual(user, {
      id: '33333333-3333-3333-3333-333333333301',
      username: 'tiepnhan01',
      password_hash: '$2b$10$hash',
      full_name: 'Nguyễn Văn An',
      role_id: '11111111-1111-1111-1111-111111111101',
      role_code: 'INTAKE_OFFICER',
      permissions: ['CASE_CREATE', 'CASE_VIEW'],
      is_active: true,
    });
  });

  it('findByUsername trả về mảng rỗng khi permissions là null và trả null khi không tìm thấy hoặc rỗng', async () => {
    const mockEmptyPerm = createMockDb([
      {
        id: '33333333-3333-3333-3333-333333333399',
        username: 'noroleperm',
        password_hash: '$2b$10$hash',
        full_name: 'Không quyền',
        role_id: '11111111-1111-1111-1111-111111111199',
        role_code: 'EMPTY_ROLE',
        permissions: null,
        is_active: true,
      },
    ]);
    const serviceA = new UsersService(mockEmptyPerm.db);
    const user = await serviceA.findByUsername('noroleperm');
    assert.deepEqual(user?.permissions, []);

    const mockNotFound = createMockDb([]);
    const serviceB = new UsersService(mockNotFound.db);
    assert.equal(await serviceB.findByUsername('khongtontai'), null);
    assert.equal(await serviceB.findByUsername(''), null);
    assert.equal(mockNotFound.calls.length, 1);
  });

  it('findById trả về UserRecord không có password_hash và kiểm tra định dạng UUID', async () => {
    const now = new Date('2026-12-04T00:00:00.000Z');
    const { db, calls } = createMockDb([
      {
        id: '33333333-3333-3333-3333-333333333304',
        username: 'admin',
        full_name: 'Quản Trị Viên',
        role_id: '11111111-1111-1111-1111-111111111104',
        role_code: 'SYSTEM_ADMIN',
        permissions: ['AUDIT_LOG_VIEW', 'USER_ROLE_MANAGE'],
        is_active: true,
        created_at: now,
        updated_at: now,
      },
    ]);
    const service = new UsersService(db);

    assert.equal(await service.findById('not-a-uuid'), null);
    assert.equal(await service.findById(''), null);
    assert.equal(calls.length, 0);

    const user = await service.findById('33333333-3333-3333-3333-333333333304');
    assert.equal(calls.length, 1);
    assert.ok(user);
    assert.equal('password_hash' in user, false);
    assert.equal(user.role_code, 'SYSTEM_ADMIN');
    assert.deepEqual(user.permissions, ['AUDIT_LOG_VIEW', 'USER_ROLE_MANAGE']);
    assert.equal(user.created_at, now);
    assert.equal(user.updated_at, now);
  });
});
