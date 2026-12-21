import { brandGradientStops, palette } from '@drmayday/shared';

/** Màu, phông, bo góc và bóng dùng chung cho Ant Design và các biến --dm-*. */
export const colors = {
  ...palette,
  primary: '#076B68',
  primaryHover: '#085955',
  primaryActive: '#084641',
  primaryWeak: '#E2F3F1',
  bg: '#F3F6F8',
  surface: '#FFFFFF',
  ink: '#24282B',
  ink2: '#444C50',
  ink3: '#5C666A',
  line: '#D2DDE3',
  line2: '#E3EAEE',
  rowHover: '#F1F9F8',
  tableHead: '#F6F8FA',
  nav: '#10343D',
  navText: '#DDECEF',
  navMuted: '#A4C2C6',
  navHover: '#1B4550',
  navActive: '#17625F',
  navAccent: '#9AE8D6',
  green: '#206B42',
  greenWeak: '#E6F5EA',
  amber: '#86500B',
  amberWeak: '#FFF2D9',
  red: '#A93534',
  redWeak: '#FDECE9',
  slate: '#455971',
  slateWeak: '#EDF1F7',
} as const;

export const fonts = {
  sans: "'Source Sans 3 Variable', 'Segoe UI', system-ui, sans-serif",
  brand: "'Sora', 'Source Sans 3 Variable', system-ui, sans-serif",
  num: "'Source Sans 3 Variable', 'Segoe UI', system-ui, sans-serif",
} as const;

export const radius = { xs: 5, sm: 7, md: 11, lg: 14 } as const;

export const shadows = {
  soft: '0 1px 2px rgba(16,52,61,0.04)',
  card: '0 3px 8px rgba(16,52,61,0.08), 0 8px 24px rgba(16,52,61,0.05)',
  pop: '0 12px 40px rgba(16,52,61,0.17)',
} as const;

const [deep, mid, bright] = brandGradientStops;

export const gradients = {
  /** Banner Tổng quan, logo, nửa thương hiệu của màn đăng nhập. */
  brand: `linear-gradient(120deg, ${deep} 0%, ${mid} 55%, ${bright} 100%)`,
} as const;
