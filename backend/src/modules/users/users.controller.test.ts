import 'reflect-metadata';
import * as assert from 'node:assert/strict';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { describe, it } from 'node:test';
import { PERMISSIONS_KEY } from '../auth/auth.decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesController } from './roles.controller';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

describe('Users API controllers', () => {
  it('protects user and role endpoints with JWT and USER_ROLE_MANAGE', () => {
    for (const controller of [UsersController, RolesController]) {
      const guards = Reflect.getMetadata(GUARDS_METADATA, controller) as unknown[];
      const permissions = Reflect.getMetadata(PERMISSIONS_KEY, controller);

      assert.ok(guards.includes(JwtAuthGuard));
      assert.deepEqual(permissions, ['USER_ROLE_MANAGE']);
    }
  });

  it('returns 400 for malformed IDs and 404 when a valid ID is absent', async () => {
    const usersService = {
      async findById() {
        return null;
      },
    } as unknown as UsersService;
    const controller = new UsersController(usersService);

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
