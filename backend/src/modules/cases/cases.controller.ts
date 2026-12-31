import { Body, Controller, Get, HttpCode, Ip, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { CurrentUserContext } from '../../common/types/current-user-context.interface';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { CreateCaseActivityDto } from './dto/create-case-activity.dto';
import { CreateCaseDto } from './dto/create-case.dto';
import { SearchCasesQuery } from './dto/search-cases.query';
import { CasesService } from './cases.service';

@ApiTags('cases')
@ApiBearerAuth()
@Controller('cases')
export class CasesController {
  constructor(private readonly casesService: CasesService) {}

  // GET /api/cases?keyword=&status=&assignee_id=&unassigned=&from=&to=&page=1&limit=10
  @Get()
  @RequirePermissions('CASE_VIEW')
  @ApiOperation({
    summary: 'Tra cứu hồ sơ vụ việc',
    description: 'Lọc theo mã/tiêu đề, trạng thái, cán bộ xử lý, trạng thái chưa phân công (unassigned=true), khoảng thời gian tiếp nhận; trả { items, total, page, limit }, mới nhất trước.',
  })
  search(@Query() query: SearchCasesQuery, @CurrentUser() user: CurrentUserContext) {
    return this.casesService.search(query, user);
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

  // G13-094: Case Officer tự nhận hồ sơ RECEIVED chưa có người phụ trách.
  @Post(':id/claim')
  @HttpCode(200)
  @RequirePermissions('CASE_UPDATE')
  @ApiOperation({
    summary: 'Tự nhận hồ sơ vụ việc',
    description: 'Chỉ cán bộ xử lý được nhận hồ sơ RECEIVED chưa có người phụ trách. Hồ sơ đã được nhận hoặc không ở trạng thái RECEIVED trả HTTP 409.',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID hoặc mã hồ sơ (code)',
  })
  claim(
    @Param('id') id: string,
    @CurrentUser() user: CurrentUserContext,
    @Ip() ip: string,
  ) {
    return this.casesService.claim(id, user, ip || null);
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

  // POST /api/cases/:id/activities
  @Post(':id/activities')
  @RequirePermissions('ACTIVITY_CREATE')
  @ApiOperation({
    summary: 'Ghi nhận diễn biến xử lý hồ sơ',
    description: 'Lưu diễn biến (người thực hiện, nội dung, thời điểm) và cập nhật trạng thái hồ sơ nếu có.',
  })
  @ApiParam({
    name: 'id',
    example: '44444444-4444-4444-4444-444444444401',
    description: 'UUID hoặc mã hồ sơ (code)',
  })
  createActivity(
    @Param('id') id: string,
    @Body() dto: CreateCaseActivityDto,
    @CurrentUser() user: CurrentUserContext,
    @Ip() ip: string,
  ) {
    return this.casesService.createActivity(id, dto, user, ip || null);
  }
}
