import { brandGradientStops, palette } from '@drmayday/shared';

/**
 * Token giao diện Web. Màu lấy từ bảng màu dùng chung `palette` (@drmayday/shared, giao diện đợt 2);
 * file này là nơi DUY NHẤT của Web ghép mã màu (dải chuyển màu, bóng). Theme antd (antd-theme.ts)
 * và biến CSS --dm-* (css-variables.ts) đều sinh từ đây; nơi khác không viết hex/rgba.
 */
export const colors = palette;

const [deep, mid, bright] = brandGradientStops;

export const gradients = {
  /** Banner Tổng quan, logo, nửa thương hiệu của màn đăng nhập. */
  brand: `linear-gradient(120deg, ${deep} 0%, ${mid} 55%, ${bright} 100%)`,
} as const;

export const fonts = {
  sans: "'Be Vietnam Pro', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  /** CHỈ cho số liệu: mã hồ sơ, số đếm, điểm số. */
  num: "'Sora', 'Be Vietnam Pro', system-ui, sans-serif",
} as const;

export const radius = { xs: 6, sm: 10, md: 16, lg: 22 } as const;

export const shadows = {
  soft: '0 1px 2px rgba(16,40,44,0.04), 0 6px 20px rgba(16,40,44,0.06)',
  card: '0 10px 34px rgba(16,40,44,0.10)',
  pop: '0 24px 64px rgba(16,40,44,0.22)',
  /** Bóng màu thương hiệu dưới banner và logo. */
  brand: '0 10px 24px rgba(12,124,119,0.26)',
  /** Bóng nhẹ dưới nút chính. */
  button: '0 4px 12px rgba(12,124,119,0.22)',
} as const;
