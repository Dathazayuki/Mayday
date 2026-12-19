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
  softDeleteUserId?: number;
  screeningRule?: { matchKey: string; templateId: string; templateName: string };
  lockedTemplateCode?: string;
  unlockedTemplateCode?: string;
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
    if (typeof body?.softDeleteUserId === 'number') {
      testHooksState.softDeletedUserIds.add(body.softDeleteUserId);
    }
    if (body?.screeningRule) {
      testHooksState.screeningRules.set(body.screeningRule.matchKey, {
        template_id: body.screeningRule.templateId,
        template_name: body.screeningRule.templateName,
      });
    }
    if (typeof body?.lockedTemplateCode === 'string') {
      testHooksState.lockedTemplateCodes.add(body.lockedTemplateCode.toUpperCase());
    }
    if (typeof body?.unlockedTemplateCode === 'string') {
      testHooksState.lockedTemplateCodes.delete(body.unlockedTemplateCode.toUpperCase());
    }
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
