import { Prisma } from '../generated/prisma/client.js';
import { lockRecord } from '../medical-records/medical-records.repository.js';
import { fromDbId, toDbId } from '../prisma/db-id.js';

export interface RecordAccessInfo {
  recordId: number;
  patientId: number;
  assignedDoctorId: number | null;
  status: string;
}

interface AccessRow {
  patient_id: bigint;
  assigned_doctor_id: bigint | null;
  status: string;
}

/** Cùng quy ước với bệnh án: bác sĩ phụ trách là bác sĩ của phiên đầu (D-B6).
 * Khi ghi, giữ khoá hồ sơ tới lúc lưu xong cả phiếu và các dòng chi tiết. */
export async function findOrderRecord(
  db: Prisma.TransactionClient,
  recordId: number,
  lock = false,
): Promise<RecordAccessInfo | null> {
  const id = toDbId(recordId);
  let row: AccessRow | undefined;
  if (lock) {
    const record = await lockRecord(db, recordId);
    if (record) {
      const [delRow] = await db.$queryRaw<{ deleted: boolean }[]>`
        SELECT (COALESCE(ly_do_huy, '') = 'DELETED') AS deleted
        FROM hosobenhan
        WHERE ma_ho_so = ${id}`;
      if (delRow?.deleted) return null;
      const { patientId, assignedDoctorId, status } = record;
      return { recordId, patientId, assignedDoctorId, status };
    }
  } else {
    [row] = await db.$queryRaw<AccessRow[]>`
      SELECT ma_benh_nhan AS patient_id, trang_thai AS status,
        (SELECT ma_bac_si FROM phienkham WHERE ma_ho_so = ${id}
         ORDER BY lan_kham_thu ASC LIMIT 1) AS assigned_doctor_id
      FROM hosobenhan
      WHERE ma_ho_so = ${id}
        AND loai_benh_an IN ('CAP', 'MAN')
        AND COALESCE(ly_do_huy, '') <> 'DELETED'`;
  }
  if (!row) return null;
  return {
    recordId,
    patientId: fromDbId(row.patient_id),
    assignedDoctorId: row.assigned_doctor_id === null ? null : fromDbId(row.assigned_doctor_id),
    status: row.status,
  };
}
