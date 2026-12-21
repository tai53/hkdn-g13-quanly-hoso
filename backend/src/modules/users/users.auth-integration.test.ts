import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AddressInfo } from 'node:net';
import { AppModule } from '../../app.module';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { DatabaseService } from '../../database/database.service';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TokenRevocationService } from '../auth/token-revocation.service';
import { verifyPassword } from './password.util';
import { UsersService } from './users.service';

describe('UsersService <-> AuthModule & Users HTTP API (PostgreSQL integration)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let usersServiceFromAuth: UsersService;
  let jwtService: JwtService;
  let db: DatabaseService;

  before(async () => {
    app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, stopAtFirstError: true }));
    app.useGlobalFilters(new AllExceptionsFilter());

    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}/api`;

    usersServiceFromAuth = app.select(AuthModule).get(UsersService);
    jwtService = app.get(JwtService);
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

  it('POST /api/users và PATCH /api/users/:id: phân quyền 401/403, tạo/cập nhật tài khoản và trả 409 khi trùng username', async () => {
    const tempUsername = 'test_g13_057_user';
    const renamedUsername = 'test_g13_057_renamed';
    const testStartedAt = new Date();

    const adminToken = await jwtService.signAsync({
      sub: '33333333-3333-3333-3333-333333333304',
      username: 'admin',
      roleCode: 'SYSTEM_ADMIN',
      jti: randomUUID(),
    });
    const nonAdminToken = await jwtService.signAsync({
      sub: '33333333-3333-3333-3333-333333333301',
      username: 'tiepnhan01',
      roleCode: 'INTAKE_OFFICER',
      jti: randomUUID(),
    });

    await db.query(`DELETE FROM users WHERE username IN ($1, $2)`, [tempUsername, renamedUsername]);

    try {
      // 1. Chưa đăng nhập -> 401
      const unauthRes = await fetch(`${baseUrl}/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(unauthRes.status, 401);

      // 2. Không có quyền USER_ROLE_MANAGE -> 403
      const forbiddenRes = await fetch(`${baseUrl}/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${nonAdminToken}`,
        },
        body: JSON.stringify({
          username: tempUsername,
          password: 'Password@123',
          full_name: 'Test User',
          role_id: '11111111-1111-1111-1111-111111111101',
        }),
      });
      assert.equal(forbiddenRes.status, 403);

      // 3. Admin tạo tài khoản mới -> 201 (không trả password_hash)
      const createRes = await fetch(`${baseUrl}/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          username: tempUsername,
          password: 'Password@123',
          full_name: 'Người Dùng G13-057',
          role_id: '11111111-1111-1111-1111-111111111101',
        }),
      });
      assert.equal(createRes.status, 201);
      const createdBody = (await createRes.json()) as Record<string, unknown>;
      assert.equal(createdBody.username, tempUsername);
      assert.equal(createdBody.role_code, 'INTAKE_OFFICER');
      assert.equal(createdBody.is_active, true);
      assert.equal('password_hash' in createdBody, false);

      const createdId = String(createdBody.id);
      const createdAuth = await usersServiceFromAuth.findByUsername(tempUsername);
      assert.ok(createdAuth);
      assert.equal(await verifyPassword('Password@123', createdAuth.password_hash), true);

      // 4. Tạo trùng username -> 409 { message }
      const dupCreateRes = await fetch(`${baseUrl}/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          username: tempUsername,
          password: 'Password@123',
          full_name: 'Trùng Username',
          role_id: '11111111-1111-1111-1111-111111111101',
        }),
      });
      assert.equal(dupCreateRes.status, 409);
      const dupBody = (await dupCreateRes.json()) as Record<string, unknown>;
      assert.equal(typeof dupBody.message, 'string');
      assert.equal('detail' in dupBody, false);

      // 5. Admin cập nhật tài khoản -> 200
      const patchRes = await fetch(`${baseUrl}/users/${createdId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          username: renamedUsername,
          full_name: 'Người Dùng Đã Sửa',
          role_id: '11111111-1111-1111-1111-111111111102',
          password: 'NewPassword@456',
          is_active: false,
        }),
      });
      assert.equal(patchRes.status, 200);
      const patchedBody = (await patchRes.json()) as Record<string, unknown>;
      assert.equal(patchedBody.username, renamedUsername);
      assert.equal(patchedBody.full_name, 'Người Dùng Đã Sửa');
      assert.equal(patchedBody.role_code, 'CASE_OFFICER');
      assert.equal(patchedBody.is_active, false);
      assert.equal('password_hash' in patchedBody, false);

      const updatedAuth = await usersServiceFromAuth.findByUsername(renamedUsername);
      assert.ok(updatedAuth);
      assert.equal(await verifyPassword('NewPassword@456', updatedAuth.password_hash), true);

      // 6. PATCH đổi username sang username đã tồn tại ('tiepnhan01') -> 409
      const dupPatchRes = await fetch(`${baseUrl}/users/${createdId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ username: 'tiepnhan01' }),
      });
      assert.equal(dupPatchRes.status, 409);

      // 7. PATCH với ID không tồn tại -> 404; ID sai định dạng -> 400
      const notFoundRes = await fetch(`${baseUrl}/users/33333333-3333-3333-3333-333333333399`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ full_name: 'Không tồn tại' }),
      });
      assert.equal(notFoundRes.status, 404);

      const badIdRes = await fetch(`${baseUrl}/users/invalid-uuid`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ full_name: 'Sai UUID' }),
      });
      assert.equal(badIdRes.status, 400);

      // 8. [BUG-SP06-001] PATCH với giá trị null hoặc khoảng trắng cho username/full_name/field khác -> 400 (không 500)
      // và dữ liệu tài khoản trong DB không bị cập nhật sai
      for (const invalidPayload of [
        { username: null },
        { full_name: null },
        { password: null },
        { role_id: null },
        { is_active: null },
        { username: '   ' },
        { full_name: '   ' },
        { username: 'should_not_apply', full_name: null },
        { full_name: 'Should Not Apply', username: null },
      ]) {
        const badFieldRes = await fetch(`${baseUrl}/users/${createdId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify(invalidPayload),
        });
        assert.equal(badFieldRes.status, 400);
        const errBody = (await badFieldRes.json()) as Record<string, unknown>;
        assert.equal(typeof errBody.message, 'string');
      }

      const unchangedUser = await usersServiceFromAuth.findById(createdId);
      assert.ok(unchangedUser);
      assert.equal(unchangedUser.username, renamedUsername);
      assert.equal(unchangedUser.full_name, 'Người Dùng Đã Sửa');
      assert.equal(unchangedUser.role_code, 'CASE_OFFICER');
      assert.equal(unchangedUser.is_active, false);
    } finally {
      await db.query(
        `DELETE FROM audit_logs
         WHERE user_id = $1::uuid AND action IN ('CREATE', 'UPDATE', 'DEACTIVATE') AND created_at >= $2`,
        ['33333333-3333-3333-3333-333333333304', testStartedAt],
      );
      await db.query(`DELETE FROM users WHERE username IN ($1, $2)`, [tempUsername, renamedUsername]);
    }
  });

  it('PATCH /api/users/:id/status: vô hiệu hóa, kích hoạt lại, ghi audit log và chặn tài khoản bị khóa đăng nhập', async () => {
    const tempUsername = 'test_g13_058_status';
    const testStartedAt = new Date();
    const adminId = '33333333-3333-3333-3333-333333333304';

    const adminToken = await jwtService.signAsync({
      sub: adminId,
      username: 'admin',
      roleCode: 'SYSTEM_ADMIN',
      jti: randomUUID(),
    });
    const nonAdminToken = await jwtService.signAsync({
      sub: '33333333-3333-3333-3333-333333333301',
      username: 'tiepnhan01',
      roleCode: 'INTAKE_OFFICER',
      jti: randomUUID(),
    });

    await db.query(`DELETE FROM users WHERE username = $1`, [tempUsername]);

    try {
      // 1. Tạo tài khoản mới -> audit log CREATE
      const createRes = await fetch(`${baseUrl}/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          username: tempUsername,
          password: 'Password@123',
          full_name: 'Tài khoản G13-058',
          role_id: '11111111-1111-1111-1111-111111111101',
        }),
      });
      assert.equal(createRes.status, 201);
      const created = (await createRes.json()) as { id: string; is_active: boolean };
      assert.equal(created.is_active, true);

      const userToken = await jwtService.signAsync({
        sub: created.id,
        username: tempUsername,
        roleCode: 'INTAKE_OFFICER',
        jti: randomUUID(),
      });
      const guard = new JwtAuthGuard(
        app.get(Reflector),
        jwtService,
        usersServiceFromAuth,
        app.get(TokenRevocationService),
      );
      const makeCtx = (token: string) =>
        ({
          getHandler: () => UsersService,
          getClass: () => UsersService,
          switchToHttp: () => ({
            getRequest: () => ({ headers: { authorization: `Bearer ${token}` } }),
          }),
        }) as unknown as Parameters<JwtAuthGuard['canActivate']>[0];

      // Khi đang active: Guard cho qua và findByUsername trả is_active = true
      assert.equal(await guard.canActivate(makeCtx(userToken)), true);

      // 2. Tài khoản thường không được gọi PATCH /users/:id/status -> 403; thiếu token -> 401
      const unauthStatusRes = await fetch(`${baseUrl}/users/${created.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: false }),
      });
      assert.equal(unauthStatusRes.status, 401);

      const forbiddenStatusRes = await fetch(`${baseUrl}/users/${created.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${nonAdminToken}`,
        },
        body: JSON.stringify({ is_active: false }),
      });
      assert.equal(forbiddenStatusRes.status, 403);

      // 3. Validate đầu vào sai -> 400; ID không tồn tại -> 404
      const invalidBodyRes = await fetch(`${baseUrl}/users/${created.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ is_active: 'false' }),
      });
      assert.equal(invalidBodyRes.status, 400);

      const notFoundStatusRes = await fetch(`${baseUrl}/users/33333333-3333-3333-3333-333333333399/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ is_active: false }),
      });
      assert.equal(notFoundStatusRes.status, 404);

      // 4. Admin vô hiệu hóa tài khoản -> 200, is_active = false, ghi audit DEACTIVATE
      const deactivateRes = await fetch(`${baseUrl}/users/${created.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ is_active: false }),
      });
      assert.equal(deactivateRes.status, 200);
      const deactivated = (await deactivateRes.json()) as Record<string, unknown>;
      assert.equal(deactivated.is_active, false);
      assert.equal('password_hash' in deactivated, false);

      // Tài khoản bị vô hiệu hóa: findByUsername trả is_active = false và JwtAuthGuard chặn với 401
      const disabledLookup = await usersServiceFromAuth.findByUsername(tempUsername);
      assert.equal(disabledLookup?.is_active, false);
      await assert.rejects(() => guard.canActivate(makeCtx(userToken)), /Tài khoản đã bị khóa/);

      // 5. Admin kích hoạt lại tài khoản -> 200, is_active = true, ghi audit UPDATE
      const reactivateRes = await fetch(`${baseUrl}/users/${created.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ is_active: true }),
      });
      assert.equal(reactivateRes.status, 200);
      const reactivated = (await reactivateRes.json()) as Record<string, unknown>;
      assert.equal(reactivated.is_active, true);

      // Tài khoản kích hoạt lại dùng bình thường trở lại
      const enabledLookup = await usersServiceFromAuth.findByUsername(tempUsername);
      assert.equal(enabledLookup?.is_active, true);
      assert.equal(await guard.canActivate(makeCtx(userToken)), true);

      // 6. Kiểm tra audit_logs đã ghi đủ CREATE, DEACTIVATE, UPDATE theo thứ tự
      const logs = await db.query<{ action: string; result: string }>(
        `SELECT action, result
         FROM audit_logs
         WHERE user_id = $1::uuid AND created_at >= $2
         ORDER BY created_at ASC`,
        [adminId, testStartedAt],
      );
      assert.deepEqual(
        logs.map((row) => `${row.action}:${row.result}`),
        ['CREATE:SUCCESS', 'DEACTIVATE:SUCCESS', 'UPDATE:SUCCESS'],
      );
    } finally {
      await db.query(
        `DELETE FROM audit_logs
         WHERE user_id = $1::uuid AND action IN ('CREATE', 'UPDATE', 'DEACTIVATE') AND created_at >= $2`,
        [adminId, testStartedAt],
      );
      await db.query(`DELETE FROM users WHERE username = $1`, [tempUsername]);
    }
  });
});
