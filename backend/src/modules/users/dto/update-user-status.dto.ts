import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class UpdateUserStatusDto {
  @ApiProperty({
    example: false,
    description: 'Trạng thái hoạt động của tài khoản (true: kích hoạt, false: vô hiệu hóa)',
  })
  @IsBoolean({ message: 'is_active phải là kiểu boolean' })
  is_active!: boolean;
}
