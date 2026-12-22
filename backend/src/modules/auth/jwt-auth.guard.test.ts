import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PermissionCode } from '../../common/types/permission-code.type';
import { UsersService } from '../users/users.service';
import { UserRecord } from '../users/users.types';
import { IS_PUBLIC_KEY, PERMISSIONS_KEY } from './auth.decorators';
import { AuthenticatedRequest } from './auth.types';
import { JwtAuthGuard } from './jwt-auth.guard';
import { TokenRevocationService } from './token-revocation.service';

const SECRET = 'secret_dung_cho_unit_test_toi_thieu_32_ky_tu';
const USER_ID = '33333333-3333-3333-3333-333333333301';
const JTI = '0b0f7b1e-6c55-4c38-9d3e-2f1f5c1a7801';

const jwt = new JwtService({
  secret: SECRET,
  signOptions: { algorithm: 'HS256', expiresIn: '1h' },
  verifyOptions: { algorithms: ['HS256'] },
});

function makeUser(overrides: Partial<UserRecord> = {}): UserRecord {
  return {
    id: USER_ID,
    username: 'tiepnhan01',
    full_name: 'Nguyễn Văn An',
    role_id: '11111111-1111-1111-1111-111111111101',
    role_code: 'INTAKE_OFFICER',
    permissions: ['CASE_CREATE', 'CASE_VIEW'],
    is_active: true,
    created_at: new Date('2026-01-01T00:00:00Z'),
    updated_at: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

function makeGuard(user: UserRecord | null = makeUser(), revokedJtis: string[] = []) {
  const findByIdCalls: string[] = [];
  const usersService = {
    async findById(id: string) {
      findByIdCalls.push(id);
      return user;
    },
  } as unknown as UsersService;
  const tokenRevocation = {
    async isRevoked(jti: string) {
      return revokedJtis.includes(jti);
    },
  } as unknown as TokenRevocationService;
  return { guard: new JwtAuthGuard(new Reflector(), jwt, usersService, tokenRevocation), findByIdCalls };
}

interface RouteMeta {
  isPublic?: boolean;
  handlerPermissions?: PermissionCode[];
  classPermissions?: PermissionCode[];
}

function makeContext(authorization: string | undefined, meta: RouteMeta = {}) {
  // Gắn metadata giống như decorator thật (@Public, @RequirePermissions) lên handler và class.
  class TestController {}
  function handler() {}
  if (meta.isPublic) Reflect.defineMetadata(IS_PUBLIC_KEY, true, handler);
  if (meta.handlerPermissions) Reflect.defineMetadata(PERMISSIONS_KEY, meta.handlerPermissions, handler);
  if (meta.classPermissions) Reflect.defineMetadata(PERMISSIONS_KEY, meta.classPermissions, TestController);

  const request = { headers: authorization === undefined ? {} : { authorization } } as AuthenticatedRequest;
  const context = {
    getHandler: () => handler,
    getClass: () => TestController,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { context, request };
}

async function bearer(payload: object = { sub: USER_ID, username: 'tiepnhan01', jti: JTI }) {
  return `Bearer ${await jwt.signAsync(payload)}`;
}

async function expectReject(promise: Promise<unknown>, type: Function, message: string | RegExp) {
  await assert.rejects(promise, (err: Error) => {
    assert.ok(err instanceof type, `mong đợi ${type.name}, nhận ${err.constructor.name}`);
    assert.match(err.message, typeof message === 'string' ? new RegExp(message) : message);
    return true;
  });
}

describe('JwtAuthGuard (unit)', () => {
  it('@Public(): cho qua khi không có token và không truy vấn DB', async () => {
    const { guard, findByIdCalls } = makeGuard();
    const { context } = makeContext(undefined, { isPublic: true });

    assert.equal(await guard.canActivate(context), true);
    assert.equal(findByIdCalls.length, 0);
  });

  it('401 khi thiếu header Authorization', async () => {
    const { guard } = makeGuard();
    await expectReject(guard.canActivate(makeContext(undefined).context), UnauthorizedException, 'thiếu token');
  });

  it('401 khi header không đúng dạng "Bearer <token>"', async () => {
    const { guard } = makeGuard();
    const token = await jwt.signAsync({ sub: USER_ID, username: 'tiepnhan01' });
    for (const header of [token, `Basic ${token}`, 'Bearer', `Bearer ${token} thua`]) {
      await expectReject(guard.canActivate(makeContext(header).context), UnauthorizedException, 'thiếu token');
    }
  });

  it('401 khi token ký bằng secret khác', async () => {
    const { guard } = makeGuard();
    const other = new JwtService({ secret: 'mot_secret_khac_hoan_toan_dai_hon_32_ky_tu' });
    const header = `Bearer ${await other.signAsync({ sub: USER_ID })}`;
    await expectReject(guard.canActivate(makeContext(header).context), UnauthorizedException, 'Token không hợp lệ');
  });

  it('401 khi token là chuỗi rác', async () => {
    const { guard } = makeGuard();
    await expectReject(
      guard.canActivate(makeContext('Bearer abc.def.ghi').context),
      UnauthorizedException,
      'Token không hợp lệ',
    );
  });

  it('401 "hết hạn" khi token đã quá hạn', async () => {
    const { guard } = makeGuard();
    // Ký bằng JwtService không có expiresIn mặc định để tự đặt exp trong quá khứ.
    const noDefaultExpiry = new JwtService({ secret: SECRET, signOptions: { algorithm: 'HS256' } });
    const expired = await noDefaultExpiry.signAsync({ sub: USER_ID, exp: Math.floor(Date.now() / 1000) - 60 });
    await expectReject(
      guard.canActivate(makeContext(`Bearer ${expired}`).context),
      UnauthorizedException,
      'hết hạn',
    );
  });

  it('401 khi payload thiếu sub', async () => {
    const { guard, findByIdCalls } = makeGuard();
    const header = await bearer({ username: 'tiepnhan01', jti: JTI });
    await expectReject(guard.canActivate(makeContext(header).context), UnauthorizedException, 'Token không hợp lệ');
    assert.equal(findByIdCalls.length, 0);
  });

  it('401 khi token thiếu jti hoặc jti không phải UUID (không thể thu hồi được)', async () => {
    const { guard, findByIdCalls } = makeGuard();
    for (const payload of [{ sub: USER_ID }, { sub: USER_ID, jti: 'khong-phai-uuid' }]) {
      const header = await bearer(payload);
      await expectReject(guard.canActivate(makeContext(header).context), UnauthorizedException, 'Token không hợp lệ');
    }
    assert.equal(findByIdCalls.length, 0);
  });

  it('401 khi token đã bị thu hồi; token khác của cùng tài khoản vẫn dùng được', async () => {
    const { guard } = makeGuard(makeUser(), [JTI]);
    const { context, request } = makeContext(await bearer());
    await expectReject(guard.canActivate(context), UnauthorizedException, 'Phiên đăng nhập đã kết thúc');
    assert.equal(request.user, undefined);
    assert.equal(request.token, undefined);

    const otherSession = await bearer({ sub: USER_ID, username: 'tiepnhan01', jti: JTI.replace(/1$/, '2') });
    assert.equal(await guard.canActivate(makeContext(otherSession).context), true);
  });

  it('401 khi tài khoản không còn tồn tại', async () => {
    const { guard, findByIdCalls } = makeGuard(null);
    await expectReject(guard.canActivate(makeContext(await bearer()).context), UnauthorizedException, 'không tồn tại');
    assert.deepEqual(findByIdCalls, [USER_ID]);
  });

  it('401 khi tài khoản bị khóa (is_active = false)', async () => {
    const { guard } = makeGuard(makeUser({ is_active: false }));
    await expectReject(guard.canActivate(makeContext(await bearer()).context), UnauthorizedException, 'bị khóa');
  });

  it('403 khi thiếu một trong các quyền yêu cầu', async () => {
    const { guard } = makeGuard();
    const { context, request } = makeContext(await bearer(), { handlerPermissions: ['CASE_VIEW', 'CASE_ASSIGN'] });
    await expectReject(guard.canActivate(context), ForbiddenException, 'không có quyền');
    assert.equal(request.user, undefined);
  });

  it('cho qua khi có đủ quyền và gắn CurrentUserContext vào request.user', async () => {
    const { guard } = makeGuard();
    const { context, request } = makeContext(await bearer(), { handlerPermissions: ['CASE_CREATE', 'CASE_VIEW'] });

    assert.equal(await guard.canActivate(context), true);
    assert.deepEqual(request.user, {
      id: USER_ID,
      username: 'tiepnhan01',
      full_name: 'Nguyễn Văn An',
      role_id: '11111111-1111-1111-1111-111111111101',
      role_code: 'INTAKE_OFFICER',
      permissions: ['CASE_CREATE', 'CASE_VIEW'],
    });
    assert.equal(request.token?.jti, JTI);
    assert.equal(typeof request.token?.exp, 'number');
  });

  it('route không khai báo quyền: chỉ cần đăng nhập hợp lệ', async () => {
    const { guard } = makeGuard(makeUser({ permissions: [] }));
    const { context, request } = makeContext(await bearer());
    assert.equal(await guard.canActivate(context), true);
    assert.equal(request.user?.id, USER_ID);
  });

  it('quyền khai báo ở class được áp dụng; khai báo ở handler thì ghi đè class', async () => {
    const { guard } = makeGuard();

    const onClass = makeContext(await bearer(), { classPermissions: ['USER_ROLE_MANAGE'] });
    await expectReject(guard.canActivate(onClass.context), ForbiddenException, 'không có quyền');

    const overridden = makeContext(await bearer(), {
      classPermissions: ['USER_ROLE_MANAGE'],
      handlerPermissions: ['CASE_VIEW'],
    });
    assert.equal(await guard.canActivate(overridden.context), true);
  });
});
