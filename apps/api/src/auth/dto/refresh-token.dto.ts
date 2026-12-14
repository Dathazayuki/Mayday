import type { RefreshTokenRequest } from '@drmayday/shared';
import { IsDefined, IsNotEmpty, IsString } from 'class-validator';

/** POST /auth/refresh-token — SLIDE2 (cập nhật 06/12/2026). */
export class RefreshTokenDto implements RefreshTokenRequest {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  refresh_token: string;
}
