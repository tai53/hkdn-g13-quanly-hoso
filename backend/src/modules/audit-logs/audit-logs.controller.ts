import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditLogsQueryDto } from './audit-logs-query.dto';
import { AuditLogsService } from './audit-logs.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RequirePermissions } from '../auth/auth.decorators';

@ApiTags('audit-logs')
@ApiBearerAuth()
@Controller('audit-logs')
@UseGuards(JwtAuthGuard)
@RequirePermissions('AUDIT_LOG_VIEW')
export class AuditLogsController {
  constructor(private readonly auditLogsService: AuditLogsService) {}

  @Get()
  @ApiOperation({
    summary: 'Tra cứu nhật ký truy cập hệ thống',
    description: 'Hỗ trợ lọc theo tài khoản, thao tác, hồ sơ, kết quả và thời gian; phân trang, mới nhất trước.',
  })
  findAll(@Query() query: AuditLogsQueryDto) {
    return this.auditLogsService.findAll(query);
  }
}
