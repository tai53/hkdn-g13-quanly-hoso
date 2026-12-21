import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

export class LoginDto {
  @IsString({ message: 'username phải là chuỗi ký tự' })
  @IsNotEmpty({ message: 'username không được để trống' })
  @Matches(/\S/, { message: 'username không được chỉ chứa khoảng trắng' })
  @MaxLength(50, { message: 'username tối đa 50 ký tự' })
  username!: string;

  @IsString({ message: 'password phải là chuỗi ký tự' })
  @IsNotEmpty({ message: 'password không được để trống' })
  password!: string;
}
