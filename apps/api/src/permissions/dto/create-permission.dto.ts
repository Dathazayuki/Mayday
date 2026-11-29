import { FIELD_LIMITS, type CreatePermissionRequest } from '@drmayday/shared';
import { IsDefined, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

/** POST /permissions — Sheet perm01. */
export class CreatePermissionDto implements CreatePermissionRequest {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @MaxLength(FIELD_LIMITS.permission_name)
  @Matches(/^[a-z][a-z0-9_.:-]*$/)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(255) // quyenhan.mo_ta TEXT: giữ giới hạn API
  @Matches(/^[^<>]*$/)
  description?: string;
}
