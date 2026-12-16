import type { MedicalRecordStatus } from '@drmayday/shared';
import type { StatusTone } from '../theme/StatusBadge';

/** Tông màu của từng trạng thái bệnh án: badge, ô số liệu, chấm đầu cột, biểu đồ phân bố. */
export const MEDICAL_RECORD_STATUS_TONES: Record<MedicalRecordStatus, StatusTone> = {
  draft: 'neutral',
  pending: 'amber',
  in_progress: 'primary',
  completed: 'green',
  cancelled: 'red',
};
