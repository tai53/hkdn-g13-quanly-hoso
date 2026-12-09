import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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

export class CreateUserDto {
  @ApiProperty({ example: 'tiepnhan02', description: 'Tên đăng nhập (duy nhất, tối đa 50 ký tự)' })
  @Transform(trimString)
  @Matches(USERNAME_REGEX, { message: 'username chỉ được gồm chữ, số, dấu chấm, gạch dưới hoặc gạch ngang' })
  @MaxLength(50, { message: 'username tối đa 50 ký tự' })
  @IsString({ message: 'username phải là chuỗi' })
  @IsNotEmpty({ message: 'username là bắt buộc' })
  username!: string;

  @ApiProperty({ example: 'Test@1234', description: 'Mật khẩu đăng nhập (6–100 ký tự)' })
  @MaxLength(100, { message: 'password tối đa 100 ký tự' })
  @MinLength(6, { message: 'password tối thiểu 6 ký tự' })
  @IsString({ message: 'password phải là chuỗi' })
  @IsNotEmpty({ message: 'password là bắt buộc' })
  password!: string;

  @ApiProperty({ example: 'Trần Thị Bình', description: 'Họ và tên người dùng' })
  @Transform(trimString)
  @MaxLength(150, { message: 'full_name tối đa 150 ký tự' })
  @IsString({ message: 'full_name phải là chuỗi' })
  @IsNotEmpty({ message: 'full_name là bắt buộc' })
  full_name!: string;

  @ApiProperty({ example: '11111111-1111-1111-1111-111111111101', description: 'UUID của vai trò (roles.id)' })
  @Matches(USER_UUID_REGEX, { message: 'role_id phải là UUID hợp lệ' })
  @IsString({ message: 'role_id phải là chuỗi UUID' })
  @IsNotEmpty({ message: 'role_id là bắt buộc' })
  role_id!: string;

  @ApiPropertyOptional({ example: true, default: true, description: 'Trạng thái hoạt động của tài khoản' })
  @IsBoolean({ message: 'is_active phải là kiểu boolean' })
  @IsOptional()
  is_active?: boolean;
}
