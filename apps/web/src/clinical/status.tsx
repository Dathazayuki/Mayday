import { MEDICAL_RECORD_STATUS_LABELS, type MedicalRecordStatus } from '@drmayday/shared';
import { StatusBadge } from '../theme/StatusBadge';
import { MEDICAL_RECORD_STATUS_TONES } from './status-tones';

export function MedicalRecordStatusTag({ status }: { status: MedicalRecordStatus }) {
  return (
    <StatusBadge tone={MEDICAL_RECORD_STATUS_TONES[status]}>
      {MEDICAL_RECORD_STATUS_LABELS[status]}
    </StatusBadge>
  );
}
