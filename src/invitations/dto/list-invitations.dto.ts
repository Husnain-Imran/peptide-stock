import { IsEnum, IsOptional, IsString } from 'class-validator';
import { paginationQueryDto } from 'src/pagination/dtos/pagination.dto';
import { Role } from 'src/users/enums/Role.enum';
import { InvitationStatus } from '../enums/InvitationStatus.enum';

import { Transform } from 'class-transformer';
export class ListInvitationsDto extends paginationQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  search?: string;
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @IsOptional()
  @IsEnum(InvitationStatus)
  status?: InvitationStatus;
}
