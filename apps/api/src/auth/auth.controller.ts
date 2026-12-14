import { Body, Controller, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type {
  CreateStaffResponseData,
  LoginResponseData,
  RefreshTokenResponseData,
  SignupResponseData,
} from '@drmayday/shared';
import { ResponseCode } from '../common/response-code.decorator.js';
import { RequirePermission } from '../permissions/require-permission.decorator.js';
import { RequireRole } from '../roles/require-role.decorator.js';
import { AuthService } from './auth.service.js';
import { CurrentUser } from './current-user.decorator.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { CreateStaffDto } from './dto/create-staff.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { SignupDto } from './dto/signup.dto.js';
import type { VerifiedJwt } from './jwt-payload.js';
import { Public } from './public.decorator.js';

/** Sheet tab 1.1–1.6. */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('signup')
  @ResponseCode('1001')
  signup(@Body() dto: SignupDto): Promise<SignupResponseData> {
    return this.auth.signup(dto);
  }

  @Public()
  @Post('login')
  login(
    @Body() dto: LoginDto,
    @Req() req?: { ip?: string; headers?: Record<string, string | string[] | undefined> },
  ): Promise<LoginResponseData> {
    const platform =
      typeof req?.headers?.['x-client-platform'] === 'string'
        ? req.headers['x-client-platform']
        : undefined;
    const deviceName =
      typeof req?.headers?.['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;
    return this.auth.login(dto, { platform, deviceName, ip: req?.ip });
  }

  @Public()
  @Post('refresh-token')
  refreshToken(
    @Body() dto: RefreshTokenDto,
    @Req() req?: { ip?: string },
  ): Promise<RefreshTokenResponseData> {
    return this.auth.refreshToken(dto, req?.ip);
  }

  @ApiBearerAuth()
  @Post('logout')
  async logout(@CurrentUser() user: VerifiedJwt): Promise<Record<string, never>> {
    await this.auth.logout(user);
    return {};
  }

  @Public()
  @Post('forgot-password')
  async forgotPassword(@Body() dto: ForgotPasswordDto): Promise<Record<string, never>> {
    await this.auth.forgotPassword(dto);
    return {};
  }

  @Public()
  @Post('reset-password')
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<Record<string, never>> {
    await this.auth.resetPassword(dto);
    return {};
  }

  @ApiBearerAuth()
  @Put('change-password')
  async changePassword(
    @CurrentUser() user: VerifiedJwt,
    @Body() dto: ChangePasswordDto,
  ): Promise<Record<string, never>> {
    await this.auth.changePassword(user, dto);
    return {};
  }

  @ApiBearerAuth()
  @Post('admin/create-staff')
  @RequireRole('admin')
  @RequirePermission('manage_users')
  @ResponseCode('1001')
  createStaff(
    @Body() dto: CreateStaffDto,
    @Req() req: { isLegacyApi?: boolean },
  ): Promise<CreateStaffResponseData> {
    return this.auth.createStaff(dto, Boolean(req?.isLegacyApi));
  }
}
