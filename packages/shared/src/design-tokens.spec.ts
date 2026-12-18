import { describe, expect, it } from 'vitest';
import { brandGradientStops, palette } from './design-tokens.js';

const COLOR = /^(#[0-9A-F]{6}|rgba\(\d{1,3},\d{1,3},\d{1,3},(0|1|0?\.\d+)\))$/;

describe('palette', () => {
  it('mọi màu là hex 6 chữ số viết hoa hoặc rgba() viết liền', () => {
    for (const [name, value] of Object.entries(palette)) {
      expect({ name, ok: COLOR.test(value) }).toEqual({ name, ok: true });
    }
  });

  it('dải chuyển màu thương hiệu đi từ tối → primary → sáng', () => {
    expect(brandGradientStops).toEqual([
      palette.primaryDeep,
      palette.primary,
      palette.primaryBright,
    ]);
  });
});
