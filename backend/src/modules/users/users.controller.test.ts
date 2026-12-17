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
import { IS_PUBLIC_KEY, PERMISSIONS_KEY } from '../auth/auth.decorators';
import { RolesController } from './roles.controller';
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

describe('Users API controllers', () => {
    it('requires USER_ROLE_MANAGE without public access or local guards', () => {
    for (const controller of [UsersController, RolesController]) {
      assert.deepEqual(
        Reflect.getMetadata(GUARDS_METADATA, controller) ?? [],
        [],
      );

      assert.notEqual(
        Reflect.getMetadata(IS_PUBLIC_KEY, controller),
        true,
      );

      assert.deepEqual(
        Reflect.getMetadata(PERMISSIONS_KEY, controller),
        ['USER_ROLE_MANAGE'],
      );
    }
  });


  it('returns 400 for malformed IDs and 404 when a valid ID is absent', async () => {
    const usersService = {
      async findById() {
        return null;
      },
    } as unknown as UsersService;
    const controller = new UsersController(
      usersService,
      {} as AuditLogsService,
    );

    await assert.rejects(
      () => controller.findById('not-a-uuid'),
      BadRequestException,
    );
    await assert.rejects(
      () => controller.findById('33333333-3333-3333-3333-333333333399'),
      NotFoundException,
    );
  });
});

describe('UsersController create/update (unit)', () => {
  it('UsersController.create and update write the matching audit actions', async () => {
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

  it('UsersService.create returns 409 for a duplicate username and 400 for missing role', async () => {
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

  it('UsersService.update validates UUID, missing users and empty bodies', async () => {
    const dbEmpty = {
      async query() {
        return [];
      },
    } as unknown as DatabaseService;
    const service = new UsersService(dbEmpty);

    await assert.rejects(
      () => service.update('not-a-uuid', { full_name: 'A' }),
      BadRequestException,
    );
    await assert.rejects(
      () => service.update('33333333-3333-3333-3333-333333333399', { full_name: 'A' }),
      NotFoundException,
    );

    const dbFound = {
      async query() {
        return [{
          id: '33333333-3333-3333-3333-333333333301',
          username: 'tiepnhan01',
          full_name: 'Nguyễn Văn An',
          role_id: '11111111-1111-1111-1111-111111111101',
          role_code: 'INTAKE_OFFICER',
          permissions: ['CASE_CREATE'],
          is_active: true,
          created_at: new Date(),
          updated_at: new Date(),
        }];
      },
    } as unknown as DatabaseService;
    const serviceFound = new UsersService(dbFound);

    await assert.rejects(
      () => serviceFound.update('33333333-3333-3333-3333-333333333301', {}),
      BadRequestException,
    );

    // [BUG-SP06-001] Defensive check: gọi trực tiếp service với giá trị null phải trả 400 (BadRequestException)
    for (const invalidPayload of [
      { username: null as unknown as string },
      { full_name: null as unknown as string },
      { password: null as unknown as string },
      { role_id: null as unknown as string },
      { is_active: null as unknown as boolean },
      { username: '   ' },
      { full_name: '   ' },
    ]) {
      await assert.rejects(
        () => serviceFound.update('33333333-3333-3333-3333-333333333301', invalidPayload),
        BadRequestException,
      );
    }
  });
});
