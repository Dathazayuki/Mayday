/**
 * Bảng màu thương hiệu DrMayDay (giao diện đợt 2, phương án "Xanh ngọc y khoa").
 * NGUỒN DUY NHẤT của mã màu cho cả Web (apps/web/src/theme/tokens.ts) và Mobile (apps/mobile/src/theme).
 * Độ tương phản đã kiểm theo WCAG: chữ trắng trên primary 5.0:1, ink2/ink3 trên nền trắng 6.9:1 / 4.9:1.
 */
export const palette = {
  primary: '#0C7C77',
  primaryHover: '#0A6B66',
  primaryActive: '#085853',
  primaryWeak: 'rgba(12,124,119,0.12)',
  /** Hai đầu dải chuyển màu thương hiệu (banner, logo, đầu màn mobile). */
  primaryDeep: '#0A5F5B',
  primaryBright: '#1A9E92',
  bg: '#EEF4F3',
  surface: '#FFFFFF',
  ink: '#17292D',
  ink2: '#4A5D63',
  ink3: '#627378',
  line: '#DCE6E5',
  line2: '#EAF1F0',
  rowHover: '#F4F8F8',
  green: '#3E8048',
  greenWeak: 'rgba(62,128,72,0.13)',
  amber: '#9C6B15',
  amberWeak: 'rgba(181,121,31,0.15)',
  red: '#B8433A',
  redWeak: 'rgba(184,67,58,0.12)',
  slate: '#3B4045',
  slateWeak: 'rgba(59,64,69,0.09)',
  /** Chữ và icon đặt trên nền thương hiệu (banner, nút chính). */
  onBrand: '#FFFFFF',
  onBrandMuted: 'rgba(255,255,255,0.82)',
  /** Vòng tròn trang trí mờ trên banner. */
  brandGlow: 'rgba(255,255,255,0.10)',
} as const;

export type PaletteColor = keyof typeof palette;

/** Dải chuyển màu thương hiệu: tối → primary → sáng (góc 120°). */
export const brandGradientStops = [
  palette.primaryDeep,
  palette.primary,
  palette.primaryBright,
] as const;
