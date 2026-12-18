import type { MedicalRecordStatus } from '@drmayday/shared';
import { colors } from '@/theme';

/** Màu chữ và nền của huy hiệu trạng thái. */
export const RECORD_STATUS_COLORS: Record<
  MedicalRecordStatus,
  { text: string; background: string }
> = {
  draft: { text: colors.ink2, background: colors.line2 },
  pending: { text: colors.amber, background: colors.amberWeak },
  in_progress: { text: colors.primary, background: colors.primaryWeak },
  completed: { text: colors.green, background: colors.greenWeak },
  cancelled: { text: colors.red, background: colors.redWeak },
};
