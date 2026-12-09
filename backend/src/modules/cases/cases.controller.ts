import { Body, Controller, Get, Ip, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { CreateCaseDto } from './dto/create-case.dto';
import { CasesService } from './cases.service';

@ApiTags('cases')
@Controller('cases')
export class CasesController {
  constructor(private readonly casesService: CasesService) {}

  // GET /api/cases
  @Get()
  findAll() {
    return this.casesService.findAll();
  }

  // GET /api/cases/:id (nhận UUID hoặc mã hồ sơ HS-2026-0001)
  @Get(':id')
  @ApiParam({
    name: 'id',
    example: '44444444-4444-4444-4444-444444444401',
    description: 'UUID hoặc mã hồ sơ (code)',
  })
  findOne(@Param('id') id: string) {
    return this.casesService.findOne(id);
  }

  // POST /api/cases
  // Quyền CASE_CREATE được kiểm tra khi JwtAuthGuard bật toàn ứng dụng;
  // trước đó @CurrentUser() tạm trả tài khoản mẫu tiepnhan01 (STUB).
  @Post()
  @RequirePermissions('CASE_CREATE')
  @ApiOperation({
    summary: 'Tạo hồ sơ vụ việc',
    description: 'Lưu hồ sơ (mã tự sinh) và diễn biến RECEIVED của người tạo trong cùng một transaction; ghi nhật ký CREATE.',
  })
  create(@Body() dto: CreateCaseDto, @CurrentUser() user: CurrentUserContext, @Ip() ip: string) {
    return this.casesService.create(dto, user, ip || null);
  }
}
