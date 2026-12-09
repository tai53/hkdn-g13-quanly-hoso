import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiParam, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuditAction } from '../audit-logs/audit-logs.types';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersQueryDto } from './users-query.dto';
import { UsersService } from './users.service';
import { UserRecord } from './users.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

  @Get()
  findAll(@Query() query: UsersQueryDto) {
    return this.usersService.findAll(query);
  }

  @Get(':id')
  async findById(@Param('id') id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new BadRequestException('id phải là UUID hợp lệ');
    }

    const user = await this.usersService.findById(id);
    if (!user) {
      throw new NotFoundException('Không tìm thấy tài khoản');
    }
    return user;
  }

  @Post()
  async create(
    @Body() dto: CreateUserDto,
    @CurrentUser() actor: CurrentUserContext,
    @Req() req: Request,
  ): Promise<UserRecord> {
    const created = await this.usersService.create(dto);
    await this.logUserAction('CREATE', actor, req);
    return created;
  }

  @Patch(':id/status')
  @ApiParam({
    name: 'id',
    example: '33333333-3333-3333-3333-333333333301',
    description: 'UUID của tài khoản người dùng',
  })
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() actor: CurrentUserContext,
    @Req() req: Request,
  ): Promise<UserRecord> {
    const updated = await this.usersService.updateStatus(id, dto.is_active);
    await this.logUserAction(dto.is_active ? 'UPDATE' : 'DEACTIVATE', actor, req);
    return updated;
  }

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
    await this.logUserAction(dto.is_active === false ? 'DEACTIVATE' : 'UPDATE', actor, req);
    return updated;
  }

  private logUserAction(
    action: AuditAction,
    actor: CurrentUserContext,
    req?: Request,
  ): Promise<void> {
    return this.auditLogsService.log({
      user_id: actor.id,
      username: actor.username,
      case_id: null,
      action,
      result: 'SUCCESS',
      ip_address: req?.ip ?? null,
    });
  }
}
