import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { CurrentUser, Public } from './auth.decorators';
import { AuthenticatedRequest } from './auth.types';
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
  @ApiBearerAuth()
  logout(
    @CurrentUser() user: CurrentUserContext,
    @Req() request: AuthenticatedRequest,
  ): Promise<{ message: string }> {
    // JwtAuthGuard luôn gắn request.token cùng lúc với request.user.
    if (!request.token) {
      throw new UnauthorizedException('Chưa đăng nhập');
    }
    return this.authService.logout(user, request.token, request.ip ?? null);
  }

  @Get('me')
  @ApiBearerAuth()
  me(@CurrentUser() user: CurrentUserContext): Promise<UserRecord> {
    return this.authService.getCurrentUser(user);
  }
}
