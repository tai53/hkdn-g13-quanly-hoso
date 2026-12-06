import 'reflect-metadata';
import * as assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../app.module';
import { DatabaseService } from '../../database/database.service';
import { AuthModule } from '../auth/auth.module';
import { verifyPassword } from './password.util';
import { UsersService } from './users.service';

describe('UsersService <-> AuthModule (PostgreSQL integration)', () => {
  let app: INestApplicationContext;
  let usersServiceFromAuth: UsersService;
  let db: DatabaseService;

  before(async () => {
    app = await NestFactory.createApplicationContext(AppModule, { logger: false });
    usersServiceFromAuth = app.select(AuthModule).get(UsersService);
    db = app.get(DatabaseService);
  });

  after(async () => {
    if (app) {
      await app.close();
    }
  });

  it('AuthModule nhận được UsersService qua DI và lấy đúng thông tin các tài khoản seed', async () => {
    const tiepNhan = await usersServiceFromAuth.findByUsername('tiepnhan01');
    assert.ok(tiepNhan);
    assert.equal(tiepNhan.id, '33333333-3333-3333-3333-333333333301');
    assert.equal(tiepNhan.role_code, 'INTAKE_OFFICER');
    assert.equal(tiepNhan.is_active, true);
    assert.deepEqual(tiepNhan.permissions, ['CASE_CREATE', 'CASE_VIEW']);
    assert.equal(await verifyPassword('Test@1234', tiepNhan.password_hash), true);

    const admin = await usersServiceFromAuth.findByUsername('admin');
    assert.ok(admin);
    assert.equal(admin.role_code, 'SYSTEM_ADMIN');
    assert.deepEqual(admin.permissions, ['AUDIT_LOG_VIEW', 'USER_ROLE_MANAGE']);

    const inactiveUser = await usersServiceFromAuth.findByUsername('xuly_cu');
    assert.ok(inactiveUser);
    assert.equal(inactiveUser.is_active, false);
    assert.equal(inactiveUser.role_code, 'CASE_OFFICER');
    assert.equal(inactiveUser.permissions.length, 6);
  });

  it('findById trả về UserRecord không có password_hash và đúng permissions', async () => {
    const user = await usersServiceFromAuth.findById('33333333-3333-3333-3333-333333333303');
    assert.ok(user);
    assert.equal(user.username, 'quanly01');
    assert.equal(user.role_code, 'CASE_MANAGER');
    assert.deepEqual(user.permissions, ['CASE_ASSIGN', 'CASE_VIEW']);
    assert.equal('password_hash' in user, false);
    assert.ok(user.created_at instanceof Date);
    assert.ok(user.updated_at instanceof Date);
  });

  it('trả về null khi không tìm thấy hoặc UUID không hợp lệ', async () => {
    assert.equal(await usersServiceFromAuth.findByUsername('khong_ton_tai'), null);
    assert.equal(await usersServiceFromAuth.findById('00000000-0000-0000-0000-000000000000'), null);
    assert.equal(await usersServiceFromAuth.findById('invalid-uuid'), null);
  });

  it('trả về permissions là mảng rỗng [] khi vai trò chưa được gán quyền', async () => {
    const tempRoleCode = 'TEST_NO_PERM_G13_050';
    const tempUsername = 'test_no_perm_g13_050';

    await db.query(`DELETE FROM users WHERE username = $1`, [tempUsername]);
    await db.query(`DELETE FROM roles WHERE code = $1`, [tempRoleCode]);

    try {
      const [role] = await db.query<{ id: string }>(
        `INSERT INTO roles (code, name) VALUES ($1, $2) RETURNING id`,
        [tempRoleCode, 'Vai trò không quyền (test)'],
      );
      const [created] = await db.query<{ id: string }>(
        `INSERT INTO users (username, password_hash, full_name, role_id)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [tempUsername, '$2b$10$dummyhashvalue000000000000000000000000000000000000000', 'Test No Perm', role.id],
      );

      const authUser = await usersServiceFromAuth.findByUsername(tempUsername);
      assert.ok(authUser);
      assert.equal(authUser.role_code, tempRoleCode);
      assert.deepEqual(authUser.permissions, []);

      const userRecord = await usersServiceFromAuth.findById(created.id);
      assert.ok(userRecord);
      assert.equal(userRecord.role_code, tempRoleCode);
      assert.deepEqual(userRecord.permissions, []);
    } finally {
      await db.query(`DELETE FROM users WHERE username = $1`, [tempUsername]);
      await db.query(`DELETE FROM roles WHERE code = $1`, [tempRoleCode]);
    }
  });
});
