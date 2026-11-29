import { Module, type DynamicModule } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { TestHooksController } from './test-hooks.controller.js';

@Module({ imports: [AuthModule], controllers: [TestHooksController] })
export class TestHooksModule {}

/** Chỉ nạp TestHooksModule khi bật ENABLE_TEST_HOOKS (không bao giờ ở production). */
export function testHooksImports(): DynamicModule[] | (typeof TestHooksModule)[] {
  const appEnv = process.env.APP_ENV;
  const on =
    process.env.ENABLE_TEST_HOOKS === 'true' && (appEnv === 'development' || appEnv === 'test');
  return on ? [TestHooksModule] : [];
}
