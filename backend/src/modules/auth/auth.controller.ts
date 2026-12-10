import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { CurrentUser, Public } from './auth.decorators';
import { JwtAuthGuard } from './jwt-auth.guard';
import { AuthService, LoginResponse } from './auth.service';
import { LoginDto } from './login.dto';
import { UserRecord } from '../users/users.types';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(
    @Body() dto: LoginDto,
    @Req() request: Request,
  ): Promise<LoginResponse> {
    return this.authService.login(dto, request.ip ?? null);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  logout(
    @CurrentUser() user: CurrentUserContext,
    @Req() request: Request,
  ): Promise<{ message: string }> {
    return this.authService.logout(user, request.ip ?? null);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  me(@CurrentUser() user: CurrentUserContext): Promise<UserRecord> {
    return this.authService.getCurrentUser(user);
  }
}
