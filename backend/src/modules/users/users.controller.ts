import { Body, Controller, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiParam, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService } from './users.service';
import { UserRecord } from './users.types';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
@UseGuards(JwtAuthGuard)
@RequirePermissions('USER_ROLE_MANAGE')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  // POST /api/users
  @Post()
  async create(
    @Body() dto: CreateUserDto,
    @CurrentUser() actor: CurrentUserContext,
    @Req() req: Request,
  ): Promise<UserRecord> {
    const created = await this.usersService.create(dto);
    await this.auditLogsService.log({
      user_id: actor.id,
      username: actor.username,
      case_id: null,
      action: 'CREATE',
      result: 'SUCCESS',
      ip_address: req?.ip ?? null,
    });
    return created;
  }

  // PATCH /api/users/:id
  @Patch(':id')
  @ApiParam({
    name: 'id',
    example: '33333333-3333-3333-3333-333333333301',
    description: 'UUID của tài khoản người dùng',
  })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: CurrentUserContext,
    @Req() req: Request,
  ): Promise<UserRecord> {
    const updated = await this.usersService.update(id, dto);
    await this.auditLogsService.log({
      user_id: actor.id,
      username: actor.username,
      case_id: null,
      action: dto.is_active === false ? 'DEACTIVATE' : 'UPDATE',
      result: 'SUCCESS',
      ip_address: req?.ip ?? null,
    });
    return updated;
  }
}
