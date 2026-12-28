import { Body, Controller, Get, Ip, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { CreateCaseDto } from './dto/create-case.dto';
import { SearchCasesQuery } from './dto/search-cases.query';
import { UpdateCaseDto } from './dto/update-case.dto';
import { CasesService } from './cases.service';

@ApiTags('cases')
@ApiBearerAuth()
@Controller('cases')
export class CasesController {
  constructor(private readonly casesService: CasesService) {}

  // GET /api/cases?keyword=&status=&assignee_id=&from=&to=&page=1&limit=10
  @Get()
  @RequirePermissions('CASE_VIEW')
  @ApiOperation({
    summary: 'Tra cứu hồ sơ vụ việc',
    description: 'Lọc theo mã/tiêu đề, trạng thái, cán bộ xử lý, khoảng thời gian tiếp nhận; trả { items, total, page, limit }, mới nhất trước.',
  })
  search(@Query() query: SearchCasesQuery) {
    return this.casesService.search(query);
  }

  // GET /api/cases/:id (nhận UUID hoặc mã hồ sơ HS-2026-0001)
  @Get(':id')
  @RequirePermissions('CASE_VIEW')
  @ApiOperation({
    summary: 'Xem chi tiết hồ sơ vụ việc',
    description: 'Kèm diễn biến xử lý, tệp đính kèm (chưa gỡ), đối tượng và phương tiện; ghi nhật ký VIEW.',
  })
  @ApiParam({
    name: 'id',
    example: '44444444-4444-4444-4444-444444444401',
    description: 'UUID hoặc mã hồ sơ (code)',
  })
  findOne(@Param('id') id: string, @CurrentUser() user: CurrentUserContext, @Ip() ip: string) {
    return this.casesService.findOne(id, user, ip || null);
  }

  // POST /api/cases
  // Global JwtAuthGuard kiểm tra quyền CASE_CREATE trước khi tạo hồ sơ.
  @Post()
  @RequirePermissions('CASE_CREATE')
  @ApiOperation({
    summary: 'Tạo hồ sơ vụ việc',
    description: 'Lưu hồ sơ (mã tự sinh) và diễn biến RECEIVED của người tạo trong cùng một transaction; ghi nhật ký CREATE.',
  })
  create(@Body() dto: CreateCaseDto, @CurrentUser() user: CurrentUserContext, @Ip() ip: string) {
    return this.casesService.create(dto, user, ip || null);
  }

  @Patch(':id')
  @RequirePermissions('CASE_UPDATE')
  @ApiOperation({ summary: 'Cập nhật hồ sơ vụ việc', description: 'Cập nhật thông tin hồ sơ và ghi audit UPDATE.' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCaseDto,
    @CurrentUser() user: CurrentUserContext,
    @Ip() ip: string,
  ) {
    return this.casesService.update(id, dto, user, ip || null);
  }

  @Post(':id/claim')
  @RequirePermissions('CASE_ASSIGN')
  @ApiOperation({ summary: 'Tự nhận hồ sơ', description: 'Người dùng hiện tại nhận hồ sơ chưa được phân công; ghi audit ASSIGN.' })
  claim(@Param('id') id: string, @CurrentUser() user: CurrentUserContext, @Ip() ip: string) {
    return this.casesService.claim(id, user, ip || null);
  }
}
