import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';
import { CASE_STATUSES, CaseStatus } from '../cases.types';

const isDefined = (_object: unknown, value: unknown): boolean => value !== undefined;

export class CreateCaseActivityDto {
  @ApiPropertyOptional({
    description: 'Nội dung diễn biến xử lý (bắt buộc nếu không cập nhật trạng thái)',
    example: 'Đã lấy lời khai nhân chứng bảo vệ ca trực sáng.',
  })
  @ValidateIf(isDefined)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(2000, { message: 'content tối đa 2000 ký tự' })
  @IsString({ message: 'content phải là chuỗi' })
  @IsNotEmpty({ message: 'content không được để trống' })
  content?: string;

  @ApiPropertyOptional({
    enum: CASE_STATUSES,
    description: 'Trạng thái mới của hồ sơ nếu có thay đổi',
    example: 'IN_PROGRESS',
  })
  @ValidateIf(isDefined)
  @IsIn(CASE_STATUSES, { message: `new_status phải là một trong: ${CASE_STATUSES.join(', ')}` })
  new_status?: CaseStatus;
}
