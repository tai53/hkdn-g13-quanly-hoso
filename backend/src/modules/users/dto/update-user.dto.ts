import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { trimString, USER_UUID_REGEX, USERNAME_REGEX } from './user-dto.shared';

export class UpdateUserDto {
  @ApiPropertyOptional({ example: 'tiepnhan02', description: 'Tên đăng nhập mới (duy nhất, tối đa 50 ký tự)' })
  @Transform(trimString)
  @Matches(USERNAME_REGEX, { message: 'username chỉ được gồm chữ, số, dấu chấm, gạch dưới hoặc gạch ngang' })
  @MaxLength(50, { message: 'username tối đa 50 ký tự' })
  @IsString({ message: 'username phải là chuỗi' })
  @IsNotEmpty({ message: 'username không được để trống' })
  @IsOptional()
  username?: string;

  @ApiPropertyOptional({ example: 'NewPass@123', description: 'Mật khẩu mới (6–100 ký tự)' })
  @MaxLength(100, { message: 'password tối đa 100 ký tự' })
  @MinLength(6, { message: 'password tối thiểu 6 ký tự' })
  @IsString({ message: 'password phải là chuỗi' })
  @IsNotEmpty({ message: 'password không được để trống' })
  @IsOptional()
  password?: string;

  @ApiPropertyOptional({ example: 'Trần Thị Bình', description: 'Họ và tên mới' })
  @Transform(trimString)
  @MaxLength(150, { message: 'full_name tối đa 150 ký tự' })
  @IsString({ message: 'full_name phải là chuỗi' })
  @IsNotEmpty({ message: 'full_name không được để trống' })
  @IsOptional()
  full_name?: string;

  @ApiPropertyOptional({ example: '11111111-1111-1111-1111-111111111102', description: 'UUID vai trò mới (roles.id)' })
  @Matches(USER_UUID_REGEX, { message: 'role_id phải là UUID hợp lệ' })
  @IsString({ message: 'role_id phải là chuỗi UUID' })
  @IsOptional()
  role_id?: string;

  @ApiPropertyOptional({ example: false, description: 'Kích hoạt hoặc khóa tài khoản' })
  @IsBoolean({ message: 'is_active phải là kiểu boolean' })
  @IsOptional()
  is_active?: boolean;
}
