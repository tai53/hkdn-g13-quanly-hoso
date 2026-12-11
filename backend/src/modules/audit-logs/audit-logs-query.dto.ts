import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PageQuery } from '../../common/dto/page-query.dto';
import { AUDIT_ACTIONS, AUDIT_RESULTS } from './audit-logs.types';

/** Bộ lọc GET /audit-logs. */
export class AuditLogsQueryDto extends PageQuery {
  @ApiPropertyOptional({ description: 'Tìm theo username hoặc họ tên tài khoản', example: 'admin' })
  @IsString({ message: 'account phải là chuỗi' })
  @MaxLength(150, { message: 'account tối đa 150 ký tự' })
  @IsOptional()
  account?: string;

  @ApiPropertyOptional({ description: 'Lọc chính xác theo UUID tài khoản' })
  @Matches(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, {
    message: 'user_id phải là UUID hợp lệ',
  })
  @IsOptional()
  user_id?: string;

  @ApiPropertyOptional({ enum: AUDIT_ACTIONS })
  @IsIn(AUDIT_ACTIONS, { message: `action phải là một trong: ${AUDIT_ACTIONS.join(', ')}` })
  @IsOptional()
  action?: (typeof AUDIT_ACTIONS)[number];

  @ApiPropertyOptional({ description: 'Lọc theo UUID hồ sơ vụ việc' })
  @Matches(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, {
    message: 'case_id phải là UUID hợp lệ',
  })
  @IsOptional()
  case_id?: string;

  @ApiPropertyOptional({ enum: AUDIT_RESULTS })
  @IsIn(AUDIT_RESULTS, { message: 'result phải là SUCCESS hoặc FAILED' })
  @IsOptional()
  result?: (typeof AUDIT_RESULTS)[number];

  @ApiPropertyOptional({ description: 'Thời điểm từ (ISO 8601)', example: '2026-12-01' })
  @IsDateString({}, { message: 'from phải đúng định dạng ISO 8601' })
  @IsOptional()
  from?: string;

  @ApiPropertyOptional({ description: 'Thời điểm đến (ISO 8601, bao gồm trọn ngày nếu chỉ truyền YYYY-MM-DD)', example: '2026-12-08' })
  @IsDateString({}, { message: 'to phải đúng định dạng ISO 8601' })
  @IsOptional()
  to?: string;
}
