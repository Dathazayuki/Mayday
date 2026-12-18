import { Injectable } from '@nestjs/common';
import type { LabRequestData, LabRequestStatus, LabResultRequestData } from '@drmayday/shared';
import { AppException } from '../common/app.exception.js';
import { findOrderRecord, type RecordAccessInfo } from '../common/clinical-order.repository.js';
import { fromDbId, toDbId } from '../prisma/db-id.js';
import { PrismaService } from '../prisma/prisma.service.js';

const DB_TO_STATUS: Record<string, LabRequestStatus> = {
  CHO_KET_QUA: 'pending',
  MOT_PHAN: 'in_progress',
  HOAN_THANH: 'completed',
};

interface LabRequestRow {
  id: bigint;
  medical_record_id: bigint;
  requested_by: bigint;
  status: string;
  note: string | null;
  created_at: Date;
}

interface LabItemRow {
  id: bigint;
  lab_request_id: bigint;
  test_name: string;
  description: string | null;
}

interface LabItemWithResultRow {
  item_id: bigint;
  lab_request_id: bigint;
  test_name: string;
  item_note: string | null;
  result_id: bigint | null;
  xet_nghiem_khac: string | null;
  can_lam_sang_khac_ghi_chu: string | null;
  wbc: string | null;
  crp: string | null;
  ige_toan_phan: string | null;
  concluded_by: bigint | null;
}

interface CatalogRow {
  ma_can_lam_sang: string;
  ten: string;
  pham_vi: string;
  dang_su_dung: boolean;
}

function toLabCode(name: string): string {
  const ascii = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30);
  return ascii || 'XET_NGHIEM_KHAC';
}

function formatResultValue(row: LabItemWithResultRow): string | null {
  if (row.xet_nghiem_khac) return row.xet_nghiem_khac;
  const parts: string[] = [];
  if (row.wbc !== null) parts.push(`WBC: ${row.wbc}`);
  if (row.crp !== null) parts.push(`CRP: ${row.crp}`);
  if (row.ige_toan_phan !== null) parts.push(`IgE: ${row.ige_toan_phan}`);
  if (parts.length > 0) return parts.join(', ');
  return row.can_lam_sang_khac_ghi_chu;
}

@Injectable()
export class LabsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findMedicalRecord(recordId: number): Promise<RecordAccessInfo | null> {
    return findOrderRecord(this.prisma.db, recordId);
  }

  async createRequest(
    input: {
      medicalRecordId: number;
      requestedBy: number;
      note: string | null;
      items: { test_name: string; description?: string }[];
    },
    authorize: (record: RecordAccessInfo) => void,
  ): Promise<{ request: LabRequestData; patientId: number }> {
    return this.prisma.db.$transaction(async (tx) => {
      const record = await findOrderRecord(tx, input.medicalRecordId, true);
      if (!record) throw new AppException('4001');
      authorize(record);

      const recordId = toDbId(input.medicalRecordId);
      const visits = await tx.$queryRaw<{ ma_phien_kham: bigint; loai_benh_an: string }[]>`
        SELECT ma_phien_kham, loai_benh_an
        FROM phienkham
        WHERE ma_ho_so = ${recordId}
        ORDER BY lan_kham_thu DESC, ma_phien_kham DESC
        LIMIT 1
      `;
      const visit = visits[0];
      if (!visit) throw new AppException('4001');

      const catalog = await tx.$queryRaw<CatalogRow[]>`
        SELECT ma_can_lam_sang, ten, pham_vi, dang_su_dung FROM danhmuccanlamsang
      `;
      const byCode = new Map<string, CatalogRow>();
      const byName = new Map<string, CatalogRow>();
      for (const row of catalog) {
        byCode.set(row.ma_can_lam_sang.toUpperCase(), row);
        byName.set(row.ten.trim().toLowerCase(), row);
      }

      const codes: string[] = [];
      const descriptionsByCode = new Map<string, string>();
      for (const item of input.items) {
        const raw = item.test_name.trim();
        const existing = byCode.get(raw.toUpperCase()) ?? byName.get(raw.toLowerCase());
        const code = existing?.ma_can_lam_sang ?? toLabCode(raw);
        if (!existing || !existing.dang_su_dung || (existing.pham_vi !== 'CA_HAI' && existing.pham_vi !== visit.loai_benh_an)) {
          await tx.$executeRaw`
            INSERT INTO danhmuccanlamsang (ma_can_lam_sang, ten, nhom, pham_vi, dang_su_dung)
            VALUES (${code}, ${raw.slice(0, 200)}, 'Khác', 'CA_HAI', TRUE)
            ON CONFLICT (ma_can_lam_sang) DO UPDATE
              SET dang_su_dung = TRUE,
                  pham_vi = CASE
                    WHEN danhmuccanlamsang.pham_vi IN ('CA_HAI', ${visit.loai_benh_an})
                    THEN danhmuccanlamsang.pham_vi
                    ELSE 'CA_HAI'
                  END
          `;
        }
        codes.push(code);
        const desc = item.description?.trim();
        if (desc) descriptionsByCode.set(code, desc);
      }

      const [created] = await tx.$queryRaw<{ id: bigint }[]>`
        SELECT fn_tao_chi_dinh_can_lam_sang(
          ${visit.ma_phien_kham},
          ${toDbId(input.requestedBy)},
          ${codes}::text[],
          'THUONG',
          NULL::text,
          ${input.note}
        ) AS id
      `;
      const requestId = created!.id;

      for (const [code, desc] of descriptionsByCode) {
        await tx.$executeRaw`
          UPDATE chitietchidinhcanlamsang
          SET ghi_chu = ${desc}
          WHERE ma_chi_dinh = ${requestId} AND ma_can_lam_sang = ${code}
        `;
      }

      const [header] = await tx.$queryRaw<LabRequestRow[]>`
        SELECT
          cd.ma_chi_dinh AS id,
          pk.ma_ho_so AS medical_record_id,
          cd.ma_bac_si AS requested_by,
          cd.trang_thai AS status,
          cd.ghi_chu AS note,
          cd.thoi_diem_chi_dinh AS created_at
        FROM chidinhcanlamsang cd
        JOIN phienkham pk ON pk.ma_phien_kham = cd.ma_phien_kham
        WHERE cd.ma_chi_dinh = ${requestId}
      `;
      const savedItems = await tx.$queryRaw<LabItemRow[]>`
        SELECT
          i.ma_chi_tiet AS id,
          i.ma_chi_dinh AS lab_request_id,
          d.ten AS test_name,
          i.ghi_chu AS description
        FROM chitietchidinhcanlamsang i
        JOIN danhmuccanlamsang d ON d.ma_can_lam_sang = i.ma_can_lam_sang
        WHERE i.ma_chi_dinh = ${requestId}
        ORDER BY i.ma_chi_tiet ASC
      `;

      const request: LabRequestData = {
        id: String(header!.id),
        medical_record_id: String(header!.medical_record_id),
        requested_by: String(header!.requested_by),
        status: DB_TO_STATUS[header!.status] ?? 'pending',
        note: header!.note,
        items: savedItems.map((it) => ({
          id: String(it.id),
          test_name: it.test_name,
          description: it.description,
        })),
        created_at: header!.created_at.toISOString(),
      };
      return { request, patientId: record.patientId };
    });
  }

  async listResultsByRecord(recordId: number): Promise<LabResultRequestData[]> {
    const requests = await this.prisma.db.$queryRaw<LabRequestRow[]>`
      SELECT
        cd.ma_chi_dinh AS id,
        pk.ma_ho_so AS medical_record_id,
        cd.ma_bac_si AS requested_by,
        cd.trang_thai AS status,
        cd.ghi_chu AS note,
        cd.thoi_diem_chi_dinh AS created_at
      FROM chidinhcanlamsang cd
      JOIN phienkham pk ON pk.ma_phien_kham = cd.ma_phien_kham
      WHERE pk.ma_ho_so = ${toDbId(recordId)}
        AND cd.trang_thai <> 'HUY'
      ORDER BY cd.thoi_diem_chi_dinh DESC, cd.ma_chi_dinh DESC
    `;
    if (requests.length === 0) return [];

    const requestIds = requests.map((r) => r.id);
    const items = await this.prisma.db.$queryRaw<LabItemWithResultRow[]>`
      SELECT
        i.ma_chi_tiet AS item_id,
        i.ma_chi_dinh AS lab_request_id,
        d.ten AS test_name,
        i.ghi_chu AS item_note,
        i.ma_ket_qua_can_lam_sang AS result_id,
        k.xet_nghiem_khac,
        k.can_lam_sang_khac_ghi_chu,
        k.wbc::text AS wbc,
        k.crp::text AS crp,
        k.ige_toan_phan::text AS ige_toan_phan,
        pk_res.ma_bac_si AS concluded_by
      FROM chitietchidinhcanlamsang i
      JOIN danhmuccanlamsang d ON d.ma_can_lam_sang = i.ma_can_lam_sang
      LEFT JOIN ketquacanlamsang k ON k.ma_ket_qua_can_lam_sang = i.ma_ket_qua_can_lam_sang
      LEFT JOIN phienkham pk_res ON pk_res.ma_phien_kham = k.ma_phien_kham
      WHERE i.ma_chi_dinh = ANY(${requestIds}::bigint[])
        AND i.trang_thai <> 'HUY'
      ORDER BY i.ma_chi_tiet ASC
    `;

    const byReq = new Map<string, LabResultRequestData['items']>();
    for (const row of items) {
      const key = String(row.lab_request_id);
      const list = byReq.get(key) ?? [];
      list.push({
        id: String(row.item_id),
        test_name: row.test_name,
        result_id: row.result_id === null ? null : String(row.result_id),
        result_value: row.result_id === null ? null : formatResultValue(row),
        concluded_by: row.concluded_by === null ? null : String(row.concluded_by),
        result_note: row.can_lam_sang_khac_ghi_chu ?? row.item_note,
      });
      byReq.set(key, list);
    }

    return requests.map((req) => ({
      id: String(req.id),
      requested_by: String(req.requested_by),
      status: DB_TO_STATUS[req.status] ?? 'pending',
      note: req.note,
      items: byReq.get(String(req.id)) ?? [],
      created_at: req.created_at.toISOString(),
    }));
  }

  async upsertItemResult(input: {
    itemId: number;
    concludedBy: number;
    resultValue: string;
    resultNote: string | null;
  }): Promise<{ recordId: number; requestId: number } | null> {
    return this.prisma.db.$transaction(async (tx) => {
      const found = await tx.$queryRaw<
        {
          item_id: bigint;
          lab_request_id: bigint;
          ma_can_lam_sang: string;
          ma_ket_qua_can_lam_sang: bigint | null;
          ma_phien_kham: bigint;
          medical_record_id: bigint;
          loai_benh_an: string;
        }[]
      >`
        SELECT
          i.ma_chi_tiet AS item_id,
          i.ma_chi_dinh AS lab_request_id,
          i.ma_can_lam_sang,
          i.ma_ket_qua_can_lam_sang,
          cd.ma_phien_kham,
          pk.ma_ho_so AS medical_record_id,
          pk.loai_benh_an
        FROM chitietchidinhcanlamsang i
        JOIN chidinhcanlamsang cd ON cd.ma_chi_dinh = i.ma_chi_dinh
        JOIN phienkham pk ON pk.ma_phien_kham = cd.ma_phien_kham
        WHERE i.ma_chi_tiet = ${toDbId(input.itemId)}
          AND cd.trang_thai <> 'HUY'
          AND i.trang_thai <> 'HUY'
        FOR UPDATE OF cd
      `;
      const row = found[0];
      if (!row) return null;

      if (row.ma_ket_qua_can_lam_sang !== null) {
        await tx.$executeRaw`
          UPDATE ketquacanlamsang
          SET xet_nghiem_khac = ${input.resultValue},
              can_lam_sang_khac_ghi_chu = ${input.resultNote},
              thoi_diem_thuc_hien = coalesce(thoi_diem_thuc_hien, clock_timestamp()),
              thoi_diem_cap_nhat = clock_timestamp()
          WHERE ma_ket_qua_can_lam_sang = ${row.ma_ket_qua_can_lam_sang}
        `;
      } else {
        const visitType = row.loai_benh_an === 'CAP' ? 'CAP' : 'MAN';
        const [inserted] = await tx.$queryRaw<{ id: bigint }[]>`
          INSERT INTO ketquacanlamsang (
            ma_phien_kham,
            loai_ket_qua_can_lam_sang,
            xet_nghiem_khac,
            can_lam_sang_khac_ghi_chu,
            thoi_diem_thuc_hien
          )
          VALUES (
            ${row.ma_phien_kham},
            ${visitType},
            ${input.resultValue},
            ${input.resultNote},
            clock_timestamp()
          )
          RETURNING ma_ket_qua_can_lam_sang AS id
        `;
        const kqId = inserted!.id;
        if (visitType === 'CAP') {
          await tx.$executeRaw`
            INSERT INTO ketquacanlamsangcap (ma_ket_qua_can_lam_sang) VALUES (${kqId})
          `;
        } else {
          await tx.$executeRaw`
            INSERT INTO ketquacanlamsangman (ma_ket_qua_can_lam_sang) VALUES (${kqId})
          `;
        }
        await tx.$executeRaw`
          SELECT fn_ghi_ket_qua_chi_dinh(
            ${row.lab_request_id},
            ${kqId},
            ARRAY[${row.ma_can_lam_sang}]::text[]
          )
        `;
      }

      return {
        recordId: fromDbId(row.medical_record_id),
        requestId: fromDbId(row.lab_request_id),
      };
    });
  }
}
