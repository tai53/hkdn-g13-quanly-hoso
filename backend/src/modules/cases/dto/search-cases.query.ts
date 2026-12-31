import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PageQuery } from '../../../common/dto/page-query.dto';
import { CASE_STATUSES, CaseStatus } from '../cases.types';

/** Query của GET /cases (G13-061): lọc + phân trang theo quy ước PageQuery chung. */
export class SearchCasesQuery extends PageQuery {
  @ApiPropertyOptional({ description: 'Tìm theo mã hồ sơ hoặc tiêu đề (không phân biệt hoa thường)', example: 'HS-2026' })
  @MaxLength(100, { message: 'keyword tối đa 100 ký tự' })
  @IsString({ message: 'keyword phải là chuỗi' })
  @IsOptional()
  keyword?: string;

  @ApiPropertyOptional({ enum: CASE_STATUSES })
  @IsIn(CASE_STATUSES, { message: `status phải là một trong: ${CASE_STATUSES.join(', ')}` })
  @IsOptional()
  status?: CaseStatus;

  @ApiPropertyOptional({ example: '33333333-3333-3333-3333-333333333302' })
  @Matches(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, {
    message: 'assignee_id phải có định dạng UUID hợp lệ',
  })
  @IsOptional()
  assignee_id?: string;

  @ApiPropertyOptional({
    enum: ['true', 'false'],
    description: 'Lọc hồ sơ chưa có người phụ trách (true: chỉ lấy hồ sơ assignee_id IS NULL; false: đã phân công)',
    example: 'true',
  })
  @IsIn(['true', 'false'], { message: 'unassigned phải là true hoặc false' })
  @IsOptional()
  unassigned?: 'true' | 'false';

  @ApiPropertyOptional({ description: 'Tiếp nhận từ thời điểm (ISO 8601, so với created_at)', example: '2026-12-01' })
  @IsDateString({}, { message: 'from phải đúng định dạng ISO 8601' })
  @IsOptional()
  from?: string;

  @ApiPropertyOptional({ description: 'Tiếp nhận đến thời điểm (ISO 8601, so với created_at)', example: '2026-12-31T23:59:59+07:00' })
  @IsDateString({}, { message: 'to phải đúng định dạng ISO 8601' })
  @IsOptional()
  to?: string;
}
