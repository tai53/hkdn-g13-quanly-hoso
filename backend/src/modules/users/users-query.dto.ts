import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PageQuery } from '../../common/dto/page-query.dto';

export class UsersQueryDto extends PageQuery {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  q?: string;

  @IsOptional()
  @Matches(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
  role_id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  role_code?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  is_active?: 'true' | 'false';
}
