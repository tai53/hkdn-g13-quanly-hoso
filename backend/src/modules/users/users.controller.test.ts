import 'reflect-metadata';
import * as assert from 'node:assert/strict';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { describe, it } from 'node:test';
import { Request } from 'express';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { DatabaseService } from '../../database/database.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditLogInput } from '../audit-logs/audit-logs.types';
import { PERMISSIONS_KEY } from '../auth/auth.decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { UserRecord } from './users.types';

const ADMIN_ACTOR: CurrentUserContext = {
  id: '33333333-3333-3333-3333-333333333304',
  username: 'admin',
  full_name: 'Quản Trị Viên',
  role_id: '11111111-1111-1111-1111-111111111104',
  role_code: 'SYSTEM_ADMIN',
  permissions: ['USER_ROLE_MANAGE', 'AUDIT_LOG_VIEW'],
};

describe('UsersController & UsersService create/update (unit)', () => {
  it('bảo vệ UsersController bằng JwtAuthGuard và quyền USER_ROLE_MANAGE', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, UsersController) as unknown[];
    const permissions = Reflect.getMetadata(PERMISSIONS_KEY, UsersController);

    assert.ok(Array.isArray(guards) && guards.includes(JwtAuthGuard));
    assert.deepEqual(permissions, ['USER_ROLE_MANAGE']);
  });

  it('UsersController.create và update ghi audit log tương ứng', async () => {
    const now = new Date('2026-12-09T00:00:00.000Z');
    const sampleUser: UserRecord = {
      id: '33333333-3333-3333-3333-333333333399',
      username: 'newuser',
      full_name: 'Người Dùng Mới',
      role_id: '11111111-1111-1111-1111-111111111101',
      role_code: 'INTAKE_OFFICER',
      permissions: ['CASE_CREATE', 'CASE_VIEW'],
      is_active: true,
      created_at: now,
      updated_at: now,
    };

    const logged: AuditLogInput[] = [];
    const usersService = {
      async create() {
        return sampleUser;
      },
      async update(_id: string, dto: { is_active?: boolean }) {
        return { ...sampleUser, is_active: dto.is_active ?? sampleUser.is_active };
      },
      async updateStatus(_id: string, isActive: boolean) {
        return { ...sampleUser, is_active: isActive };
      },
    } as unknown as UsersService;
    const auditLogsService = {
      async log(input: AuditLogInput) {
        logged.push(input);
      },
    } as unknown as AuditLogsService;

    const controller = new UsersController(usersService, auditLogsService);
    const req = { ip: '127.0.0.1' } as Request;

    const created = await controller.create(
      {
        username: 'newuser',
        password: 'Test@1234',
        full_name: 'Người Dùng Mới',
        role_id: '11111111-1111-1111-1111-111111111101',
      },
      ADMIN_ACTOR,
      req,
    );
    assert.equal(created.username, 'newuser');

    await controller.update(sampleUser.id, { full_name: 'Tên Mới' }, ADMIN_ACTOR, req);
    await controller.update(sampleUser.id, { is_active: false }, ADMIN_ACTOR, req);
    await controller.updateStatus(sampleUser.id, { is_active: false }, ADMIN_ACTOR, req);
    await controller.updateStatus(sampleUser.id, { is_active: true }, ADMIN_ACTOR, req);

    assert.deepEqual(
      logged.map((entry) => entry.action),
      ['CREATE', 'UPDATE', 'DEACTIVATE', 'DEACTIVATE', 'UPDATE'],
    );
  });

  it('UsersService.create báo 409 khi trùng username và 400 khi role_id không tồn tại', async () => {
    const dbMissingRole = {
      async query() {
        return [];
      },
    } as unknown as DatabaseService;
    const serviceMissingRole = new UsersService(dbMissingRole);

    await assert.rejects(
      () =>
        serviceMissingRole.create({
          username: 'user1',
          password: 'Test@1234',
          full_name: 'User 1',
          role_id: '11111111-1111-1111-1111-111111111199',
        }),
      BadRequestException,
    );

    let callIndex = 0;
    const dbDuplicateUsername = {
      async query() {
        callIndex += 1;
        // Call 1: role exists; Call 2: existing username found
        return [{ id: 'some-uuid' }];
      },
    } as unknown as DatabaseService;
    const serviceDuplicate = new UsersService(dbDuplicateUsername);

    await assert.rejects(
      () =>
        serviceDuplicate.create({
          username: 'tiepnhan01',
          password: 'Test@1234',
          full_name: 'Trùng Username',
          role_id: '11111111-1111-1111-1111-111111111101',
        }),
      ConflictException,
    );
    assert.equal(callIndex, 2);
  });

  it('UsersService.update kiểm tra UUID, 404 và body rỗng', async () => {
    const dbEmpty = {
      async query() {
        return [];
      },
    } as unknown as DatabaseService;
    const service = new UsersService(dbEmpty);

    await assert.rejects(() => service.update('not-a-uuid', { full_name: 'A' }), BadRequestException);
    await assert.rejects(
      () => service.update('33333333-3333-3333-3333-333333333399', { full_name: 'A' }),
      NotFoundException,
    );

    const dbFound = {
      async query() {
        return [
          {
            id: '33333333-3333-3333-3333-333333333301',
            username: 'tiepnhan01',
            full_name: 'Nguyễn Văn An',
            role_id: '11111111-1111-1111-1111-111111111101',
            role_code: 'INTAKE_OFFICER',
            permissions: ['CASE_CREATE'],
            is_active: true,
            created_at: new Date(),
            updated_at: new Date(),
          },
        ];
      },
    } as unknown as DatabaseService;
    const serviceFound = new UsersService(dbFound);

    await assert.rejects(
      () => serviceFound.update('33333333-3333-3333-3333-333333333301', {}),
      BadRequestException,
    );
  });
});
