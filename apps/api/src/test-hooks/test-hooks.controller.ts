import { Body, Controller, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { Public } from '../auth/public.decorator.js';
import { AuthService } from '../auth/auth.service.js';
import { testClock } from '../common/test-clock.js';
import { testHooksEnabled, testHooksState } from './test-hooks.state.js';

interface HookBody {
  reset?: boolean;
  otpFailure?: boolean;
  minioFailure?: boolean;
  advanceMs?: number;
}

/**
 * Hook chỉ dành cho bộ mayday-test (OTP, đồng hồ, lỗi MinIO). Chỉ được nạp khi ENABLE_TEST_HOOKS=true
 * và APP_ENV là development/test (xem TestHooksModule); production không có route này.
 */
@Public()
@Controller('__test-hooks')
export class TestHooksController {
  constructor(private readonly auth: AuthService) {}

  @Post('state')
  set(@Body() body: HookBody): { clock_offset_ms: number } {
    this.assertEnabled();
    if (body?.reset) {
      testHooksState.reset();
      testClock.offsetMs = 0;
      this.auth.resetThrottles();
    }
    if (typeof body?.otpFailure === 'boolean') testHooksState.otpFailure = body.otpFailure;
    if (typeof body?.minioFailure === 'boolean') testHooksState.minioFailure = body.minioFailure;
    if (typeof body?.advanceMs === 'number') testClock.offsetMs += body.advanceMs;
    return { clock_offset_ms: testClock.offsetMs };
  }

  @Get('otp/:phone')
  otp(@Param('phone') phone: string): { otp: string | null } {
    this.assertEnabled();
    return { otp: testHooksState.otps.get(phone) ?? null };
  }

  private assertEnabled(): void {
    if (!testHooksEnabled()) throw new NotFoundException();
  }
}
