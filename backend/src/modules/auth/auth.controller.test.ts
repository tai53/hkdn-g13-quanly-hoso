import 'reflect-metadata';
import * as assert from 'node:assert/strict';
import { ExecutionContext, HttpStatus, UnauthorizedException } from '@nestjs/common';
import {
  GUARDS_METADATA,
  HTTP_CODE_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
  ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants';
import { describe, it } from 'node:test';
import { Request } from 'express';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { CurrentUser, IS_PUBLIC_KEY } from './auth.decorators';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('AuthController', () => {
  it('@CurrentUser reads request.user and rejects requests without an authenticated user', () => {
    class TestController {
      handler(_user: CurrentUserContext): void {}
    }
    CurrentUser()(TestController.prototype, 'handler', 0);

    const metadata = Reflect.getMetadata(
      ROUTE_ARGS_METADATA,
      TestController,
      'handler',
    ) as Record<string, {
      data: unknown;
      factory: (data: unknown, context: ExecutionContext) => CurrentUserContext;
    }>;
    const { data, factory } = Object.values(metadata)[0];
    const user: CurrentUserContext = {
      id: '33333333-3333-3333-3333-333333333304',
      username: 'admin',
      full_name: 'Quản Trị Viên',
      role_id: '11111111-1111-1111-1111-111111111104',
      role_code: 'SYSTEM_ADMIN',
      permissions: ['USER_ROLE_MANAGE'],
    };
    const contextWithUser = {
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;
    const contextWithoutUser = {
      switchToHttp: () => ({ getRequest: () => ({}) }),
    } as unknown as ExecutionContext;

    assert.equal(factory(data, contextWithUser), user);
    assert.throws(
      () => factory(data, contextWithoutUser),
      UnauthorizedException,
    );
  });

  it('exposes login as public POST with HTTP 200', () => {
    const method = AuthController.prototype.login;

    assert.equal(Reflect.getMetadata(PATH_METADATA, method), 'login');
    assert.equal(Reflect.getMetadata(METHOD_METADATA, method), 1);
    assert.equal(Reflect.getMetadata(HTTP_CODE_METADATA, method), HttpStatus.OK);
    assert.equal(Reflect.getMetadata(IS_PUBLIC_KEY, method), true);
  });

  it('guards logout and me without imposing a permission requirement', () => {
    const logoutGuards = Reflect.getMetadata(
      GUARDS_METADATA,
      AuthController.prototype.logout,
    ) as unknown[];
    const meGuards = Reflect.getMetadata(
      GUARDS_METADATA,
      AuthController.prototype.me,
    ) as unknown[];

    assert.ok(logoutGuards.includes(JwtAuthGuard));
    assert.ok(meGuards.includes(JwtAuthGuard));
    assert.equal(
      Reflect.getMetadata(HTTP_CODE_METADATA, AuthController.prototype.logout),
      HttpStatus.OK,
    );
  });

  it('passes request IP to login and logout and delegates current user lookup', async () => {
    const calls: unknown[][] = [];
    const authService = {
      async login(dto: unknown, ip: unknown) {
        calls.push(['login', dto, ip]);
        return { access_token: 'signed-token', user: { username: 'admin' } };
      },
      async logout(user: unknown, ip: unknown) {
        calls.push(['logout', user, ip]);
        return { message: 'Đăng xuất thành công' };
      },
      async getCurrentUser(user: unknown) {
        calls.push(['me', user]);
        return { username: 'admin' };
      },
    } as unknown as AuthService;
    const controller = new AuthController(authService);
    const dto = { username: 'admin', password: 'Test@1234' };
    const user: CurrentUserContext = {
      id: '33333333-3333-3333-3333-333333333304',
      username: 'admin',
      full_name: 'Quản Trị Viên',
      role_id: '11111111-1111-1111-1111-111111111104',
      role_code: 'SYSTEM_ADMIN',
      permissions: ['USER_ROLE_MANAGE'],
    };
    const request = { ip: '127.0.0.1' } as Request;

    assert.deepEqual(await controller.login(dto, request), {
      access_token: 'signed-token',
      user: { username: 'admin' },
    });
    assert.deepEqual(await controller.logout(user, request), {
      message: 'Đăng xuất thành công',
    });
    assert.deepEqual(await controller.me(user), { username: 'admin' });
    assert.deepEqual(calls, [
      ['login', dto, '127.0.0.1'],
      ['logout', user, '127.0.0.1'],
      ['me', user],
    ]);
  });
});
