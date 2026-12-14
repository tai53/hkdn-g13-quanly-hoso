import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { trimString, USER_UUID_REGEX, USERNAME_REGEX } from './user-dto.shared';

// [BUG-SP06-001] PATCH Users trả HTTP 500 khi truyền giá trị null (#27):
// Dùng @ValidateIf(..., value !== undefined) thay @IsOptional() để chỉ bỏ qua khi field bị lược bỏ,
// còn truyền tường minh null vẫn chạy validator của field đó và trả HTTP 400.
const isDefined = (_object: unknown, value: unknown): boolean => value !== undefined;

export class UpdateUserDto {
  @ApiPropertyOptional({ example: 'tiepnhan02', description: 'Tên đăng nhập mới (duy nhất, tối đa 50 ký tự)' })
  @ValidateIf(isDefined)
  @Transform(trimString)
  @Matches(USERNAME_REGEX, { message: 'username chỉ được gồm chữ, số, dấu chấm, gạch dưới hoặc gạch ngang' })
  @MaxLength(50, { message: 'username tối đa 50 ký tự' })
  @IsString({ message: 'username phải là chuỗi' })
  @IsNotEmpty({ message: 'username không được để trống' })
  username?: string;

  @ApiPropertyOptional({ example: 'NewPass@123', description: 'Mật khẩu mới (6–100 ký tự)' })
  @ValidateIf(isDefined)
  @MaxLength(100, { message: 'password tối đa 100 ký tự' })
  @MinLength(6, { message: 'password tối thiểu 6 ký tự' })
  @IsString({ message: 'password phải là chuỗi' })
  @IsNotEmpty({ message: 'password không được để trống' })
  password?: string;

  @ApiPropertyOptional({ example: 'Trần Thị Bình', description: 'Họ và tên mới' })
  @ValidateIf(isDefined)
  @Transform(trimString)
  @MaxLength(150, { message: 'full_name tối đa 150 ký tự' })
  @IsString({ message: 'full_name phải là chuỗi' })
  @IsNotEmpty({ message: 'full_name không được để trống' })
  full_name?: string;

  @ApiPropertyOptional({ example: '11111111-1111-1111-1111-111111111102', description: 'UUID vai trò mới (roles.id)' })
  @ValidateIf(isDefined)
  @Matches(USER_UUID_REGEX, { message: 'role_id phải là UUID hợp lệ' })
  @IsString({ message: 'role_id phải là chuỗi UUID' })
  role_id?: string;

  @ApiPropertyOptional({ example: false, description: 'Kích hoạt hoặc khóa tài khoản' })
  @ValidateIf(isDefined)
  @IsBoolean({ message: 'is_active phải là kiểu boolean' })
  is_active?: boolean;
}
