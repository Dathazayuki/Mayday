import { AppException } from './app.exception.js';
import { DOCTOR_ROLE } from '../medical-records/record-access.js';
import { integerQueryValue } from './paginated.js';
import { isBlank } from './text.js';

export function parseRecordId(raw: unknown, field = 'medical_record_id'): number {
  if (raw == null || isBlank(raw)) throw new AppException('2001', { field });
  const id = integerQueryValue(raw);
  if (typeof id !== 'number' || (Number.isFinite(id) && !Number.isInteger(id))) {
    throw new AppException('2002', { field });
  }
  if (!Number.isSafeInteger(id) || id < 1) throw new AppException('2003', { field });
  return id;
}

export function orderText(value: unknown, field: string, max: number): string | undefined {
  if (value == null) return undefined;
  if (typeof value !== 'string') throw new AppException('2002', { field });
  const text = value.trim();
  // Tên không chứa dấu thẻ. Ghi chú lâm sàng vẫn được dùng < và > để so sánh.
  const isName = field === 'medicine_name' || field === 'test_name';
  if (Array.from(text).length > max || text.includes('\0') || (isName && /[<>]/.test(text))) {
    throw new AppException('2003', { field });
  }
  return text || undefined;
}

export function assertOrderAccess(
  roleName: string,
  userId: number,
  record: { assignedDoctorId: number | null; status: string },
): void {
  if (roleName !== DOCTOR_ROLE) throw new AppException('3103');
  if (record.status === 'completed' || record.status === 'cancelled')
    throw new AppException('4003');
  if (record.status !== 'in_progress') throw new AppException('4002');
  if (record.assignedDoctorId !== userId) throw new AppException('3105');
}
