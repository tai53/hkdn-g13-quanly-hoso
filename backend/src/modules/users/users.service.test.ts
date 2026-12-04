import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DatabaseService } from '../../database/database.service';
import { UsersService } from './users.service';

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
