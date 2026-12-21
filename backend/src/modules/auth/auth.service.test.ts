import * as assert from 'node:assert/strict';
import { plainToInstance } from 'class-transformer';
import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { validate } from 'class-validator';
import { describe, it } from 'node:test';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditLogInput } from '../audit-logs/audit-logs.types';
import { hashPassword } from '../users/password.util';
import { UsersService } from '../users/users.service';
import { AuthUserRecord, UserRecord } from '../users/users.types';
import { AuthService } from './auth.service';
import { JwtPayload } from './auth.types';
import { LoginDto } from './login.dto';
import { TokenRevocationService } from './token-revocation.service';

const SECRET = 'g13-059-unit-test-secret-that-is-at-least-32-characters';
const jwt = new JwtService({
  secret: SECRET,
  signOptions: { algorithm: 'HS256', expiresIn: '1h' },
  verifyOptions: { algorithms: ['HS256'] },
});

function makeAuthUser(passwordHash: string, isActive = true): AuthUserRecord {
  return {
    id: '33333333-3333-3333-3333-333333333304',
    username: 'admin',
    password_hash: passwordHash,
    full_name: 'Quản Trị Viên',
    role_id: '11111111-1111-1111-1111-111111111104',
    role_code: 'SYSTEM_ADMIN',
    permissions: ['AUDIT_LOG_VIEW', 'USER_ROLE_MANAGE'],
    is_active: isActive,
  };
}

function makeUserRecord(isActive = true): UserRecord {
  return {
    id: '33333333-3333-3333-3333-333333333304',
    username: 'admin',
    full_name: 'Quản Trị Viên',
    role_id: '11111111-1111-1111-1111-111111111104',
    role_code: 'SYSTEM_ADMIN',
    permissions: ['AUDIT_LOG_VIEW', 'USER_ROLE_MANAGE'],
    is_active: isActive,
    created_at: new Date('2026-12-01T00:00:00.000Z'),
    updated_at: new Date('2026-12-02T00:00:00.000Z'),
  };
}

function makeService(options: {
  authUser?: AuthUserRecord | null;
  userRecord?: UserRecord | null;
} = {}) {
  const audits: AuditLogInput[] = [];
  const revoked: JwtPayload[] = [];
  const usersService = {
    async findByUsername() {
      return options.authUser ?? null;
    },
    async findById() {
      return options.userRecord ?? null;
    },
  } as unknown as UsersService;
  const auditLogsService = {
    async log(input: AuditLogInput) {
      audits.push(input);
    },
  } as unknown as AuditLogsService;

  const tokenRevocation = {
    async revoke(token: JwtPayload) {
      revoked.push(token);
    },
  } as unknown as TokenRevocationService;

  return {
    service: new AuthService(usersService, auditLogsService, jwt, tokenRevocation),
    audits,
    revoked,
  };
}

describe('AuthService', () => {
  it('login succeeds with a signed token, current UserRecord and success audit', async () => {
    const passwordHash = await hashPassword('Test@1234');
    const { service, audits } = makeService({
      authUser: makeAuthUser(passwordHash),
      userRecord: makeUserRecord(),
    });

    const result = await service.login(
      { username: 'admin', password: 'Test@1234' },
      '127.0.0.1',
    );
    const payload = await jwt.verifyAsync(result.access_token);

    assert.deepEqual(payload, {
      sub: '33333333-3333-3333-3333-333333333304',
      username: 'admin',
      jti: payload.jti,
      iat: payload.iat,
      exp: payload.exp,
    });
    assert.match(payload.jti, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    assert.equal(result.user.role_code, 'SYSTEM_ADMIN');
    assert.deepEqual(result.user.permissions, ['AUDIT_LOG_VIEW', 'USER_ROLE_MANAGE']);
    assert.equal('password_hash' in result.user, false);
    assert.deepEqual(audits, [{
      user_id: '33333333-3333-3333-3333-333333333304',
      username: 'admin',
      case_id: null,
      action: 'LOGIN',
      result: 'SUCCESS',
      ip_address: '127.0.0.1',
    }]);
  });

  it('each login gets its own jti so sessions can be revoked independently', async () => {
    const passwordHash = await hashPassword('Test@1234');
    const { service } = makeService({
      authUser: makeAuthUser(passwordHash),
      userRecord: makeUserRecord(),
    });
    const credentials = { username: 'admin', password: 'Test@1234' };

    const first = await jwt.verifyAsync<JwtPayload>((await service.login(credentials, null)).access_token);
    const second = await jwt.verifyAsync<JwtPayload>((await service.login(credentials, null)).access_token);
    assert.notEqual(first.jti, second.jti);
  });

  it('login rejects an unknown username without disclosing whether the account exists', async () => {
    const { service, audits } = makeService();

    await assert.rejects(
      () => service.login({ username: 'missing', password: 'Test@1234' }, '192.0.2.1'),
      (error: Error) => {
        assert.ok(error instanceof UnauthorizedException);
        assert.equal(error.message, 'Tên đăng nhập hoặc mật khẩu không đúng');
        return true;
      },
    );
    assert.deepEqual(audits, [{
      user_id: null,
      username: 'missing',
      case_id: null,
      action: 'LOGIN',
      result: 'FAILED',
      ip_address: '192.0.2.1',
    }]);
  });

  it('login rejects a wrong password and audits the located account', async () => {
    const passwordHash = await hashPassword('Correct@123');
    const { service, audits } = makeService({
      authUser: makeAuthUser(passwordHash),
    });

    await assert.rejects(
      () => service.login({ username: 'admin', password: 'Wrong@123' }, null),
      UnauthorizedException,
    );
    assert.equal(audits.length, 1);
    assert.equal(audits[0].user_id, '33333333-3333-3333-3333-333333333304');
    assert.equal(audits[0].result, 'FAILED');
    assert.equal(audits[0].ip_address, null);
  });

  it('login rejects an inactive account and audits it as failed', async () => {
    const passwordHash = await hashPassword('Test@1234');
    const { service, audits } = makeService({
      authUser: makeAuthUser(passwordHash, false),
    });

    await assert.rejects(
      () => service.login({ username: 'admin', password: 'Test@1234' }, '127.0.0.1'),
      UnauthorizedException,
    );
    assert.equal(audits.length, 1);
    assert.equal(audits[0].user_id, '33333333-3333-3333-3333-333333333304');
    assert.equal(audits[0].result, 'FAILED');
  });

  it('logout revokes the current token, returns the standard message and records a success audit', async () => {
    const { service, audits, revoked } = makeService();
    const user = makeUserRecord();
    const token: JwtPayload = {
      sub: user.id,
      username: user.username,
      jti: '0b0f7b1e-6c55-4c38-9d3e-2f1f5c1a7801',
      exp: 1_800_000_000,
    };

    assert.deepEqual(
      await service.logout({
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        role_id: user.role_id,
        role_code: user.role_code,
        permissions: user.permissions,
      }, token, '127.0.0.2'),
      { message: 'Đăng xuất thành công' },
    );
    assert.deepEqual(revoked, [token]);
    assert.equal(audits[0].action, 'LOGOUT');
    assert.equal(audits[0].result, 'SUCCESS');
    assert.equal(audits[0].user_id, user.id);
    assert.equal(audits[0].ip_address, '127.0.0.2');
  });

  it('GET me returns the current database record without password_hash', async () => {
    const userRecord = makeUserRecord();
    const { service } = makeService({ userRecord });
    const currentUser = {
      id: userRecord.id,
      username: userRecord.username,
      full_name: userRecord.full_name,
      role_id: userRecord.role_id,
      role_code: userRecord.role_code,
      permissions: userRecord.permissions,
    };

    const result = await service.getCurrentUser(currentUser);
    assert.deepEqual(result, userRecord);
    assert.equal('password_hash' in result, false);
  });

  it('GET me rejects a missing or inactive account with 401', async () => {
    const currentUser = {
      id: '33333333-3333-3333-3333-333333333304',
      username: 'admin',
      full_name: 'Quản Trị Viên',
      role_id: '11111111-1111-1111-1111-111111111104',
      role_code: 'SYSTEM_ADMIN',
      permissions: ['USER_ROLE_MANAGE'] as const,
    };
    const missing = makeService();
    const inactive = makeService({ userRecord: makeUserRecord(false) });

    await assert.rejects(
      () => missing.service.getCurrentUser({ ...currentUser, permissions: [...currentUser.permissions] }),
      UnauthorizedException,
    );
    await assert.rejects(
      () => inactive.service.getCurrentUser({ ...currentUser, permissions: [...currentUser.permissions] }),
      UnauthorizedException,
    );
  });

  it('LoginDto rejects missing, empty and non-string credentials', async () => {
    const invalidDtos = [
      {},
      { username: '', password: 'x' },
      { username: '   ', password: 'x' },
      { username: 'admin', password: '' },
      { username: 123, password: 'x' },
      { username: 'admin', password: false },
    ];

    for (const input of invalidDtos) {
      const dto = plainToInstance(LoginDto, input);
      assert.ok((await validate(dto)).length > 0);
    }
  });
});
