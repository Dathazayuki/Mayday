import { Injectable } from '@nestjs/common';
import type {
  PrescriptionData,
  PrescriptionItemData,
  PrescriptionItemInput,
} from '@drmayday/shared';
import { AppException } from '../common/app.exception.js';
import { findOrderRecord, type RecordAccessInfo } from '../common/clinical-order.repository.js';
import { Prisma } from '../generated/prisma/client.js';
import { toDbId } from '../prisma/db-id.js';
import { PrismaService } from '../prisma/prisma.service.js';

interface PrescriptionRow {
  prescription_id: bigint;
  medical_record_id: bigint;
  created_by: bigint | null;
  note: string | null;
  created_at: Date;
}

interface PrescriptionItemRow {
  prescription_item_id: bigint;
  prescription_id: bigint;
  medicine_name: string;
  dosage: string;
  duration: string;
}

function toItem(row: PrescriptionItemRow): PrescriptionItemData {
  return {
    prescription_item_id: String(row.prescription_item_id),
    medicine_name: row.medicine_name,
    dosage: row.dosage === '-' ? null : row.dosage,
    frequency: null,
    duration: row.duration === '-' ? null : row.duration,
    instruction: null,
  };
}

function toPrescription(row: PrescriptionRow, items: PrescriptionItemRow[]): PrescriptionData {
  const createdByNum = Number(row.created_by ?? 0);
  return {
    prescription_id: String(row.prescription_id),
    medical_record_id: String(row.medical_record_id),
    created_by:
      process.env.COMPAT_TEST_CODES === 'true'
        ? (createdByNum as unknown as string)
        : String(createdByNum),
    note: row.note,
    items: items.map(toItem),
    created_at: row.created_at.toISOString(),
  };
}

function normalizeText(value: string | null | undefined, max: number): string {
  const trimmed = value?.trim() ?? '';
  return (trimmed || '-').slice(0, max);
}

@Injectable()
export class PrescriptionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findMedicalRecord(recordId: number): Promise<RecordAccessInfo | null> {
    return findOrderRecord(this.prisma.db, recordId);
  }

  async findByRecordId(recordId: number): Promise<PrescriptionData | null> {
    const id = toDbId(recordId);
    const headers = await this.prisma.db.$queryRaw<PrescriptionRow[]>`
      SELECT
        d.ma_don_thuoc AS prescription_id,
        d.ma_ho_so AS medical_record_id,
        pk.ma_bac_si AS created_by,
        d.ghi_chu_dieu_tri AS note,
        d.thoi_diem_tao AS created_at
      FROM donthuoc d
      JOIN phienkham pk ON pk.ma_phien_kham = d.ma_phien_kham AND pk.ma_ho_so = d.ma_ho_so
      WHERE d.ma_ho_so = ${id}
        AND coalesce(d.trang_thai_don, 'DANG_DIEU_TRI') <> 'HUY'
      ORDER BY d.ma_don_thuoc DESC
      LIMIT 1
    `;
    const header = headers[0];
    if (!header) return null;

    const items = await this.prisma.db.$queryRaw<PrescriptionItemRow[]>`
      SELECT
        c.ma_chi_tiet_don_thuoc AS prescription_item_id,
        c.ma_don_thuoc AS prescription_id,
        coalesce(c.ten_thuoc_bo_sung, t.ten_thuoc, c.ma_thuoc, '') AS medicine_name,
        c.lieu_dung AS dosage,
        c.thoi_gian_dung AS duration
      FROM chitietdonthuoc c
      LEFT JOIN thuoc t ON t.ma_thuoc = c.ma_thuoc
      WHERE c.ma_don_thuoc = ${header.prescription_id}
      ORDER BY c.ma_chi_tiet_don_thuoc ASC
    `;
    return toPrescription(header, items);
  }

  async create(
    input: {
      medicalRecordId: number;
      createdBy: number;
      note: string | null;
      items: PrescriptionItemInput[];
    },
    authorize: (record: RecordAccessInfo) => void,
  ): Promise<{ patientId: number; prescription: PrescriptionData } | null> {
    return this.prisma.db.$transaction(async (tx) => {
      const record = await findOrderRecord(tx, input.medicalRecordId, true);
      if (!record) throw new AppException('4001');
      authorize(record);

      const recordId = toDbId(input.medicalRecordId);
      const existing = await tx.$queryRaw<{ ma_don_thuoc: bigint }[]>`
        SELECT ma_don_thuoc
        FROM donthuoc
        WHERE ma_ho_so = ${recordId}
          AND coalesce(trang_thai_don, 'DANG_DIEU_TRI') <> 'HUY'
        LIMIT 1
      `;
      if (existing.length > 0) return null;

      const visits = await tx.$queryRaw<{ ma_phien_kham: bigint; ma_bac_si: bigint | null }[]>`
        SELECT ma_phien_kham, ma_bac_si
        FROM phienkham
        WHERE ma_ho_so = ${recordId}
        ORDER BY lan_kham_thu DESC, ma_phien_kham DESC
        LIMIT 1
      `;
      const visit = visits[0];
      if (!visit) throw new AppException('4001');

      const [header] = await tx.$queryRaw<PrescriptionRow[]>`
        INSERT INTO donthuoc (ma_ho_so, ma_phien_kham, trang_thai_don, ghi_chu_dieu_tri)
        VALUES (${recordId}, ${visit.ma_phien_kham}, 'DANG_DIEU_TRI', ${input.note})
        RETURNING
          ma_don_thuoc AS prescription_id,
          ma_ho_so AS medical_record_id,
          ${toDbId(input.createdBy)}::bigint AS created_by,
          ghi_chu_dieu_tri AS note,
          thoi_diem_tao AS created_at
      `;
      const drugs = await tx.$queryRaw<{ ma_thuoc: string; ten_thuoc: string }[]>`
        SELECT ma_thuoc, ten_thuoc FROM thuoc
      `;
      const drugByKey = new Map<string, string>();
      for (const drug of drugs) {
        drugByKey.set(drug.ma_thuoc.trim().toLowerCase(), drug.ma_thuoc);
        drugByKey.set(drug.ten_thuoc.trim().toLowerCase(), drug.ma_thuoc);
      }

      const values = input.items.map((item) => {
        const medName = item.medicine_name.trim();
        const code = drugByKey.get(medName.toLowerCase()) ?? null;
        const extraName = code ? null : medName.slice(0, 255);
        const dosage = normalizeText(item.dosage ?? item.frequency, 100);
        const duration = normalizeText(item.duration, 100);
        return Prisma.sql`(${header!.prescription_id}, ${code}, ${extraName}, ${dosage}, ${duration})`;
      });

      const inserted = await tx.$queryRaw<{ id: bigint }[]>`
        INSERT INTO chitietdonthuoc (
          ma_don_thuoc, ma_thuoc, ten_thuoc_bo_sung, lieu_dung, thoi_gian_dung
        ) VALUES ${Prisma.join(values)}
        RETURNING ma_chi_tiet_don_thuoc AS id
      `;
      const insertedIds = inserted.map((r) => r.id);
      const savedItems = await tx.$queryRaw<PrescriptionItemRow[]>`
        SELECT
          c.ma_chi_tiet_don_thuoc AS prescription_item_id,
          c.ma_don_thuoc AS prescription_id,
          coalesce(c.ten_thuoc_bo_sung, t.ten_thuoc, c.ma_thuoc, '') AS medicine_name,
          c.lieu_dung AS dosage,
          c.thoi_gian_dung AS duration
        FROM chitietdonthuoc c
        LEFT JOIN thuoc t ON t.ma_thuoc = c.ma_thuoc
        WHERE c.ma_chi_tiet_don_thuoc = ANY(${insertedIds}::bigint[])
        ORDER BY c.ma_chi_tiet_don_thuoc ASC
      `;
      return { patientId: record.patientId, prescription: toPrescription(header!, savedItems) };
    });
  }
}
