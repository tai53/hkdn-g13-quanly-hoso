import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';

/** Các trường nghiệp vụ có thể chỉnh sửa trên hồ sơ. */
export class UpdateCaseDto {
  @ApiPropertyOptional({ example: 'Cập nhật tiêu đề hồ sơ' })
  @MaxLength(255, { message: 'title tối đa 255 ký tự' })
  @IsString({ message: 'title phải là chuỗi' })
  @IsOptional()
  title?: string;

  @ApiPropertyOptional({ example: '2026-11-24T09:00:00+07:00' })
  @IsDateString({}, { message: 'occurred_at phải đúng định dạng ISO 8601' })
  @IsOptional()
  occurred_at?: string | null;

  @ApiPropertyOptional({ example: 'Quận Bình Thạnh, TP.HCM' })
  @MaxLength(255, { message: 'location tối đa 255 ký tự' })
  @IsString({ message: 'location phải là chuỗi' })
  @IsOptional()
  location?: string | null;

  @ApiPropertyOptional({ example: 'Tóm tắt đã cập nhật' })
  @IsString({ message: 'summary phải là chuỗi' })
  @IsOptional()
  summary?: string | null;
}
