import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { RequirePermissions } from '../auth/auth.decorators';
import { UsersService } from './users.service';

@ApiBearerAuth()
@Controller('roles')
@RequirePermissions('USER_ROLE_MANAGE')
export class RolesController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  findAll() {
    return this.usersService.findRoles();
  }
}
