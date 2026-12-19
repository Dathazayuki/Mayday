/** Trạng thái hook test (chỉ có tác dụng khi ENABLE_TEST_HOOKS=true và APP_ENV là development/test). */
export const testHooksState = {
  otpFailure: false,
  minioFailure: false,
  otps: new Map<string, string>(),
  softDeletedUserIds: new Set<number>(),
  screeningRules: new Map<string, { template_id: string; template_name: string }>(),
  lockedTemplateCodes: new Set<string>(),
  reset(): void {
    this.otpFailure = false;
    this.minioFailure = false;
    this.otps.clear();
  },
};

export function testHooksEnabled(): boolean {
  const appEnv = process.env.APP_ENV;
  return (
    process.env.ENABLE_TEST_HOOKS === 'true' && (appEnv === 'development' || appEnv === 'test')
  );
}
