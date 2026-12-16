import { palette } from '@drmayday/shared';

/**
 * Theme app bệnh nhân (giao diện đợt 2, "Xanh ngọc y khoa"). Màu lấy từ bảng màu dùng chung với Web
 * (@drmayday/shared); đây là nơi DUY NHẤT của app ghép màu. Chữ và nút giữ cỡ lớn (18, cao 56) cho dễ đọc,
 * dễ bấm.
 */
export const colors = palette;

export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;

/** Cặp màu chữ/nền theo "tông" (cùng bộ tông với badge và ô icon của Web). */
export const tones = {
  primary: { fg: palette.primary, bg: palette.primaryWeak },
  green: { fg: palette.green, bg: palette.greenWeak },
  amber: { fg: palette.amber, bg: palette.amberWeak },
  red: { fg: palette.red, bg: palette.redWeak },
  slate: { fg: palette.slate, bg: palette.slateWeak },
} as const;

export type Tone = keyof typeof tones;

export const shadows = {
  /** Thẻ nội dung trên nền `bg`. */
  card: {
    shadowColor: palette.ink,
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  /** Thẻ nổi đè lên đầu màn màu thương hiệu. */
  raised: {
    shadowColor: palette.ink,
    shadowOpacity: 0.12,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
} as const;
