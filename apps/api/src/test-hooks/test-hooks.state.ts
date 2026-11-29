/** Trạng thái hook test (chỉ có tác dụng khi ENABLE_TEST_HOOKS=true và APP_ENV là development/test). */
export const testHooksState = {
  otpFailure: false,
  minioFailure: false,
  otps: new Map<string, string>(),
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
