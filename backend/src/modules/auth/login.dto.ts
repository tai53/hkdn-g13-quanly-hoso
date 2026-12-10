import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

export class LoginDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'username không được chỉ chứa khoảng trắng' })
  @MaxLength(50)
  username!: string;

  @IsString()
  @IsNotEmpty()
  password!: string;
}
