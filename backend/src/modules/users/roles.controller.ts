import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RequirePermissions } from '../auth/auth.decorators';
import { UsersService } from './users.service';

@Controller('roles')
@UseGuards(JwtAuthGuard)
@RequirePermissions('USER_ROLE_MANAGE')
export class RolesController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  findAll() {
    return this.usersService.findRoles();
  }
}
