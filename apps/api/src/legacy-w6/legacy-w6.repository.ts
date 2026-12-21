import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { toDbId } from '../prisma/db-id.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { testHooksState } from '../test-hooks/test-hooks.state.js';

export interface W6ScreeningOption {
  id: number;
  option_text: string;
  option_value: string;
}

export interface W6ScreeningQuestion {
  question_id: string;
  question_text: string;
  type_question: string;
  is_required: boolean;
  options: W6ScreeningOption[];
}

export interface W6MedicalRecord {
  id: number;
  medical_record_id: number;
  patient_id: number;
  template_id: string;
  status: string;
  assigned_doctor_id: number | null;
  created_by: number;
  instructions: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface W6Answer {
  id: number;
  medical_record_id: number;
  question_id: string;
  question_option_id: number | null;
  answer_text: string | null;
  answer_value: unknown;
  answered_by: number;
  created_at: string;
  updated_at: string;
}

interface RecordRow {
  medical_record_id: bigint;
  patient_id: bigint;
  template_id: string;
  status: string;
  assigned_doctor_id: bigint | null;
  created_by: bigint;
  instructions: string | null;
  completed_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface AnswerRow {
  id: bigint;
  medical_record_id: bigint;
  question_id: string;
  loai_cau_hoi: string;
  question_option_id: bigint | null;
  gia_tri_chu: string | null;
  gia_tri_so: string | null;
  gia_tri_ngay: Date | null;
  gia_tri_co_khong: boolean | null;
  answered_by: bigint | null;
  updated_at: Date;
}

interface ScreeningJsonOption {
  ma_code?: string;
  noi_dung?: string;
}

interface ScreeningJsonQuestion {
  ma_cau_hoi?: number | string;
  ma_code?: string;
  noi_dung?: string;
  loai?: string;
  bat_buoc?: boolean;
  lua_chon?: ScreeningJsonOption[];
}

interface ScreeningJsonSection {
  cau_hoi?: ScreeningJsonQuestion[];
}

interface ScreeningJsonForm {
  phan?: ScreeningJsonSection[];
}

const DB_TO_API_QTYPE: Record<string, string> = {
  CHU: 'text',
  SO: 'number',
  NGAY: 'date',
  CO_KHONG: 'radio',
  CHON_MOT: 'radio',
  CHON_NHIEU: 'checkbox',
};

function inferRecordType(templateId: string): 'CAP' | 'MAN' {
  const upper = templateId.toUpperCase();
  if (upper.includes('MAN') || upper.includes('CHRONIC')) {
    return 'MAN';
  }
  return 'CAP';
}

function scalarToText(text: string | null, value: unknown): string {
  if (typeof text === 'string') return text.trim();
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value).trim();
  }
  return '';
}

function toRecord(r: RecordRow): W6MedicalRecord {
  const id = Number(r.medical_record_id);
  return {
    id,
    medical_record_id: id,
    patient_id: Number(r.patient_id),
    template_id: r.template_id,
    status: r.status,
    assigned_doctor_id: r.assigned_doctor_id === null ? null : Number(r.assigned_doctor_id),
    created_by: Number(r.created_by),
    instructions: r.instructions,
    completed_at: r.completed_at ? r.completed_at.toISOString() : null,
    created_at: r.created_at.toISOString(),
    updated_at: r.updated_at.toISOString(),
  };
}

function toAnswer(r: AnswerRow): W6Answer {
  let answerValue: unknown = null;
  if (r.loai_cau_hoi === 'SO' && r.gia_tri_so !== null) {
    answerValue = Number(r.gia_tri_so);
  } else if (r.loai_cau_hoi === 'NGAY' && r.gia_tri_ngay !== null) {
    answerValue = r.gia_tri_ngay.toISOString().slice(0, 10);
  } else if (r.loai_cau_hoi === 'CO_KHONG' && r.gia_tri_co_khong !== null) {
    answerValue = r.gia_tri_co_khong;
  }
  return {
    id: Number(r.id),
    medical_record_id: Number(r.medical_record_id),
    question_id: r.question_id,
    question_option_id: r.question_option_id === null ? null : Number(r.question_option_id),
    answer_text: r.gia_tri_chu,
    answer_value: answerValue,
    answered_by: Number(r.answered_by ?? 0),
    created_at: r.updated_at.toISOString(),
    updated_at: r.updated_at.toISOString(),
  };
}

interface AnswerMeta {
  answer_text: string | null;
  answer_value: unknown;
  answered_by: number;
}

@Injectable()
export class LegacyW6Repository {
  private readonly recordCreatedBy = new Map<number, number>();
  private readonly answerMeta = new Map<number, AnswerMeta>();

  constructor(private readonly prisma: PrismaService) {}

  private withRecordMeta(rec: W6MedicalRecord): W6MedicalRecord {
    const createdBy = this.recordCreatedBy.get(rec.medical_record_id);
    return createdBy !== undefined ? { ...rec, created_by: createdBy } : rec;
  }

  async listScreeningQuestions(): Promise<W6ScreeningQuestion[]> {
    const rows = await this.prisma.db.$queryRaw<{ form: ScreeningJsonForm | null }[]>`
      SELECT fn_bo_cau_hoi_phan_loai() AS form`;
    const form = rows[0]?.form;
    if (!form || !Array.isArray(form.phan)) return [];

    const flatQuestions: ScreeningJsonQuestion[] = [];
    const questionDbIds: bigint[] = [];
    for (const section of form.phan) {
      if (!Array.isArray(section.cau_hoi)) continue;
      for (const q of section.cau_hoi) {
        flatQuestions.push(q);
        if (q.ma_cau_hoi !== undefined) {
          questionDbIds.push(BigInt(q.ma_cau_hoi));
        }
      }
    }
    if (flatQuestions.length === 0) return [];

    const optRows =
      questionDbIds.length === 0
        ? []
        : await this.prisma.db.$queryRaw<
            { ma_lua_chon: bigint; ma_cau_hoi: bigint; ma_code: string; noi_dung: string }[]
          >`
            SELECT ma_lua_chon, ma_cau_hoi, ma_code, noi_dung
            FROM luachon
            WHERE ma_cau_hoi = ANY(${questionDbIds}::bigint[])
            ORDER BY thu_tu ASC, ma_lua_chon ASC`;
    const optMap = new Map<string, { id: number; text: string; value: string }[]>();
    for (const opt of optRows) {
      const key = String(opt.ma_cau_hoi);
      const list = optMap.get(key) ?? [];
      list.push({ id: Number(opt.ma_lua_chon), text: opt.noi_dung, value: opt.ma_code });
      optMap.set(key, list);
    }

    return flatQuestions.map((q) => {
      const qKey = q.ma_cau_hoi !== undefined ? String(q.ma_cau_hoi) : '';
      const dbOpts = optMap.get(qKey);
      const options: W6ScreeningOption[] =
        dbOpts && dbOpts.length > 0
          ? dbOpts.map((o) => ({ id: o.id, option_text: o.text, option_value: o.value }))
          : (q.lua_chon ?? []).map((o, idx) => ({
              id: idx + 1,
              option_text: o.noi_dung ?? '',
              option_value: o.ma_code ?? '',
            }));
      return {
        question_id: q.ma_code ?? '',
        question_text: q.noi_dung ?? '',
        type_question: DB_TO_API_QTYPE[q.loai ?? ''] ?? 'radio',
        is_required: Boolean(q.bat_buoc),
        options,
      };
    });
  }

  async findRuleTemplate(
    matchKey: string,
  ): Promise<{ template_id: string; template_name: string } | null> {
    if (testHooksState.screeningRules.size > 0) {
      return testHooksState.screeningRules.get(matchKey) ?? null;
    }
    const activeTemplates = await this.prisma.db.$queryRaw<
      { template_id: string; template_name: string; loai_mau: string }[]
    >`
      SELECT ma_code AS template_id, ten_mau AS template_name, loai_mau
      FROM maubieu
      WHERE trang_thai = 'DANG_DUNG'
        AND loai_mau <> 'PHAN_LOAI'
      ORDER BY phien_ban DESC, ma_mau ASC`;
    if (activeTemplates.length === 0) return null;

    const upper = matchKey.toUpperCase();
    const wantsChronic =
      upper.includes('MAN') ||
      upper.includes('CHRONIC') ||
      upper.includes('TREN_6') ||
      upper.includes('OVER_6') ||
      upper.includes('TU_6_TUAN');
    const matched = activeTemplates.find((tpl) => {
      const codeUpper = tpl.template_id.toUpperCase();
      return wantsChronic
        ? codeUpper.includes('MAN') || codeUpper.includes('CHRONIC')
        : codeUpper.includes('CAP') || codeUpper.includes('ACUTE');
    });
    const chosen = matched ?? activeTemplates[0]!;
    return { template_id: chosen.template_id, template_name: chosen.template_name };
  }

  async getTemplate(
    code: string,
  ): Promise<{ code_template: string; name: string; is_active: string } | null> {
    const rows = await this.prisma.db.$queryRaw<
      { code_template: string; name: string; trang_thai: string }[]
    >`
      SELECT ma_code AS code_template, ten_mau AS name, trang_thai
      FROM maubieu
      WHERE ma_code = ${code}
      ORDER BY phien_ban DESC
      LIMIT 1`;
    const row = rows[0];
    if (!row) return null;
    return {
      code_template: row.code_template,
      name: row.name,
      is_active: row.trang_thai === 'NGUNG_DUNG' ? '0' : '1',
    };
  }

  async getQuestionInfo(
    questionId: string,
  ): Promise<{ question_id: string; code_template: string } | null> {
    const rows = await this.prisma.db.$queryRaw<{ question_id: string; code_template: string }[]>`
      SELECT q.ma_code AS question_id, m.ma_code AS code_template
      FROM cauhoi q
      JOIN maubieu m ON m.ma_mau = q.ma_mau
      WHERE q.ma_code = ${questionId}
      ORDER BY m.phien_ban DESC, q.ma_cau_hoi DESC
      LIMIT 1`;
    return rows[0] ?? null;
  }

  async getOptionInfo(
    optionId: number,
  ): Promise<{ option_id: number; question_id: string } | null> {
    const rows = await this.prisma.db.$queryRaw<{ option_id: bigint; question_id: string }[]>`
      SELECT l.ma_lua_chon AS option_id, q.ma_code AS question_id
      FROM luachon l
      JOIN cauhoi q ON q.ma_cau_hoi = l.ma_cau_hoi
      WHERE l.ma_lua_chon = ${toDbId(optionId)}
      LIMIT 1`;
    return rows[0]
      ? { option_id: Number(rows[0].option_id), question_id: rows[0].question_id }
      : null;
  }

  async getUserRole(
    userId: number,
  ): Promise<{ user_id: number; full_name: string; role_name: string } | null> {
    const rows = await this.prisma.db.$queryRaw<
      { ma_nguoi: bigint; ho_ten: string; ten_vai_tro: string }[]
    >`
      SELECT n.ma_nguoi, n.ho_ten, v.ten_vai_tro
      FROM taikhoan t
      JOIN nguoi n ON n.ma_nguoi = t.ma_nguoi
      JOIN vaitro v ON v.ma_vai_tro = t.ma_vai_tro
      WHERE n.ma_nguoi = ${toDbId(userId)}
        AND t.trang_thai_hoat_dong = TRUE
      ORDER BY t.ma_tai_khoan ASC
      LIMIT 1`;
    return rows[0]
      ? {
          user_id: Number(rows[0].ma_nguoi),
          full_name: rows[0].ho_ten,
          role_name: rows[0].ten_vai_tro,
        }
      : null;
  }

  async createRecordWithAnswers(input: {
    patientId: number;
    templateId: string;
    status: string;
    assignedDoctorId: number | null;
    createdBy: number;
    answers: {
      question_id: string;
      question_option_id: number | null;
      answer_text: string | null;
      answer_value: unknown;
    }[];
  }): Promise<W6MedicalRecord> {
    const recordType = inferRecordType(input.templateId);
    const patientDbId = toDbId(input.patientId);

    return this.prisma.db.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO benhnhan (ma_benh_nhan)
        VALUES (${patientDbId})
        ON CONFLICT (ma_benh_nhan) DO NOTHING`;

      const recs = await tx.$queryRaw<{ ma_ho_so: bigint; thoi_diem_kham_lan_dau: Date }[]>`
        INSERT INTO hosobenhan (
          ma_benh_nhan,
          loai_benh_an,
          trang_thai,
          thoi_diem_kham_lan_dau
        ) VALUES (
          ${patientDbId},
          ${recordType},
          ${input.status},
          CURRENT_TIMESTAMP
        )
        RETURNING ma_ho_so, thoi_diem_kham_lan_dau`;
      const recordId = recs[0]!.ma_ho_so;

      if (recordType === 'CAP') {
        await tx.$executeRaw`
          INSERT INTO benhanmaydaycap (ma_ho_so) VALUES (${recordId})`;
      } else {
        await tx.$executeRaw`
          INSERT INTO benhanmaydayman (ma_ho_so) VALUES (${recordId})`;
      }

      if (input.assignedDoctorId !== null) {
        const docId = toDbId(input.assignedDoctorId);
        const visits = await tx.$queryRaw<{ ma_phien_kham: bigint }[]>`
          INSERT INTO phienkham (
            ma_ho_so, ma_bac_si, loai_benh_an, ngay_kham, lan_kham_thu
          ) VALUES (
            ${recordId}, ${docId}, ${recordType}, CURRENT_DATE, 1
          )
          RETURNING ma_phien_kham`;
        const visitId = visits[0]!.ma_phien_kham;
        if (recordType === 'CAP') {
          await tx.$executeRaw`
            INSERT INTO phienkhamcap (ma_phien_kham) VALUES (${visitId})`;
        } else {
          await tx.$executeRaw`
            INSERT INTO phienkhamman (ma_phien_kham) VALUES (${visitId})`;
        }
      }

      if (input.answers.length > 0) {
        await this.writeAnswersInTx(tx, recordId, patientDbId, input.createdBy, input.templateId, input.answers);
      } else {
        const tplRows = await tx.$queryRaw<{ ma_mau: bigint; loai_mau: string }[]>`
          SELECT ma_mau, loai_mau FROM maubieu
          WHERE ma_code = ${input.templateId}
          ORDER BY phien_ban DESC LIMIT 1`;
        if (tplRows[0]) {
          await tx.$executeRaw`
            INSERT INTO phieutraloi (ma_mau, loai_mau, ma_benh_nhan, ma_ho_so, ma_nguoi_tra_loi, trang_thai)
            VALUES (${tplRows[0].ma_mau}, ${tplRows[0].loai_mau}, ${patientDbId}, ${recordId}, ${toDbId(input.createdBy)}, 'DANG_TRA_LOI')`;
        }
      }

      this.recordCreatedBy.set(Number(recordId), input.createdBy);
      const created = await this.findRecordInTx(tx, Number(recordId));
      return created!;
    });
  }

  private async findRecordInTx(
    db: { $queryRaw: PrismaService['db']['$queryRaw'] },
    id: number,
  ): Promise<W6MedicalRecord | null> {
    const rows = await db.$queryRaw<RecordRow[]>`
      SELECT
        h.ma_ho_so AS medical_record_id,
        h.ma_benh_nhan AS patient_id,
        COALESCE(
          (
            SELECT m.ma_code
            FROM phieutraloi pt
            JOIN maubieu m ON m.ma_mau = pt.ma_mau
            WHERE pt.ma_ho_so = h.ma_ho_so
            ORDER BY pt.ma_phieu DESC
            LIMIT 1
          ),
          CASE WHEN h.loai_benh_an = 'MAN' THEN 'CHRONIC' ELSE 'ACUTE' END
        ) AS template_id,
        h.trang_thai AS status,
        dau.ma_bac_si AS assigned_doctor_id,
        COALESCE(dau.ma_bac_si, h.ma_benh_nhan) AS created_by,
        COALESCE(cuoi.dan_do, h.chan_doan_ban_dau_phong_kham) AS instructions,
        CASE
          WHEN h.trang_thai = 'completed'
          THEN COALESCE(h.thoi_diem_kham_lan_dau, CURRENT_TIMESTAMP)
          ELSE NULL
        END AS completed_at,
        COALESCE(h.thoi_diem_kham_lan_dau, CURRENT_TIMESTAMP) AS created_at,
        COALESCE(h.thoi_diem_kham_lan_dau, CURRENT_TIMESTAMP) AS updated_at
      FROM hosobenhan h
      LEFT JOIN LATERAL (
        SELECT p.ma_bac_si FROM phienkham p WHERE p.ma_ho_so = h.ma_ho_so ORDER BY p.lan_kham_thu ASC LIMIT 1
      ) dau ON TRUE
      LEFT JOIN LATERAL (
        SELECT p.dan_do FROM phienkham p WHERE p.ma_ho_so = h.ma_ho_so ORDER BY p.lan_kham_thu DESC LIMIT 1
      ) cuoi ON TRUE
      WHERE h.ma_ho_so = ${toDbId(id)}
        AND h.loai_benh_an IN ('CAP', 'MAN')
        AND COALESCE(h.ly_do_huy, '') <> 'DELETED'`;
    return rows[0] ? this.withRecordMeta(toRecord(rows[0])) : null;
  }

  async findRecord(id: number): Promise<W6MedicalRecord | null> {
    return this.findRecordInTx(this.prisma.db, id);
  }

  async listRecords(filter: {
    patientId?: number;
    status?: string;
    skip: number;
    take: number;
  }): Promise<{ items: W6MedicalRecord[]; total: number }> {
    const pId = filter.patientId === undefined ? null : toDbId(filter.patientId);
    const st = filter.status ?? null;
    const [rows, countRows] = await Promise.all([
      this.prisma.db.$queryRaw<RecordRow[]>`
        SELECT
          h.ma_ho_so AS medical_record_id,
          h.ma_benh_nhan AS patient_id,
          COALESCE(
            (
              SELECT m.ma_code
              FROM phieutraloi pt
              JOIN maubieu m ON m.ma_mau = pt.ma_mau
              WHERE pt.ma_ho_so = h.ma_ho_so
              ORDER BY pt.ma_phieu DESC
              LIMIT 1
            ),
            CASE WHEN h.loai_benh_an = 'MAN' THEN 'CHRONIC' ELSE 'ACUTE' END
          ) AS template_id,
          h.trang_thai AS status,
          dau.ma_bac_si AS assigned_doctor_id,
          COALESCE(dau.ma_bac_si, h.ma_benh_nhan) AS created_by,
          COALESCE(cuoi.dan_do, h.chan_doan_ban_dau_phong_kham) AS instructions,
          CASE
            WHEN h.trang_thai = 'completed'
            THEN COALESCE(h.thoi_diem_kham_lan_dau, CURRENT_TIMESTAMP)
            ELSE NULL
          END AS completed_at,
          COALESCE(h.thoi_diem_kham_lan_dau, CURRENT_TIMESTAMP) AS created_at,
          COALESCE(h.thoi_diem_kham_lan_dau, CURRENT_TIMESTAMP) AS updated_at
        FROM hosobenhan h
        LEFT JOIN LATERAL (
          SELECT p.ma_bac_si FROM phienkham p WHERE p.ma_ho_so = h.ma_ho_so ORDER BY p.lan_kham_thu ASC LIMIT 1
        ) dau ON TRUE
        LEFT JOIN LATERAL (
          SELECT p.dan_do FROM phienkham p WHERE p.ma_ho_so = h.ma_ho_so ORDER BY p.lan_kham_thu DESC LIMIT 1
        ) cuoi ON TRUE
        WHERE h.loai_benh_an IN ('CAP', 'MAN')
          AND COALESCE(h.ly_do_huy, '') <> 'DELETED'
          AND (${pId}::bigint IS NULL OR h.ma_benh_nhan = ${pId})
          AND (${st}::text IS NULL OR h.trang_thai = ${st})
        ORDER BY COALESCE(h.thoi_diem_kham_lan_dau, CURRENT_TIMESTAMP) DESC, h.ma_ho_so DESC
        OFFSET ${filter.skip} LIMIT ${filter.take}`,
      this.prisma.db.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(*)::bigint AS count
        FROM hosobenhan h
        WHERE h.loai_benh_an IN ('CAP', 'MAN')
          AND COALESCE(h.ly_do_huy, '') <> 'DELETED'
          AND (${pId}::bigint IS NULL OR h.ma_benh_nhan = ${pId})
          AND (${st}::text IS NULL OR h.trang_thai = ${st})`,
    ]);
    return { items: rows.map((r) => this.withRecordMeta(toRecord(r))), total: Number(countRows[0]?.count ?? 0) };
  }

  async listByPatient(patientId: number): Promise<W6MedicalRecord[]> {
    const rows = await this.prisma.db.$queryRaw<RecordRow[]>`
      SELECT
        h.ma_ho_so AS medical_record_id,
        h.ma_benh_nhan AS patient_id,
        COALESCE(
          (
            SELECT m.ma_code
            FROM phieutraloi pt
            JOIN maubieu m ON m.ma_mau = pt.ma_mau
            WHERE pt.ma_ho_so = h.ma_ho_so
            ORDER BY pt.ma_phieu DESC
            LIMIT 1
          ),
          CASE WHEN h.loai_benh_an = 'MAN' THEN 'CHRONIC' ELSE 'ACUTE' END
        ) AS template_id,
        h.trang_thai AS status,
        dau.ma_bac_si AS assigned_doctor_id,
        COALESCE(dau.ma_bac_si, h.ma_benh_nhan) AS created_by,
        COALESCE(cuoi.dan_do, h.chan_doan_ban_dau_phong_kham) AS instructions,
        CASE
          WHEN h.trang_thai = 'completed'
          THEN COALESCE(h.thoi_diem_kham_lan_dau, CURRENT_TIMESTAMP)
          ELSE NULL
        END AS completed_at,
        COALESCE(h.thoi_diem_kham_lan_dau, CURRENT_TIMESTAMP) AS created_at,
        COALESCE(h.thoi_diem_kham_lan_dau, CURRENT_TIMESTAMP) AS updated_at
      FROM hosobenhan h
      LEFT JOIN LATERAL (
        SELECT p.ma_bac_si FROM phienkham p WHERE p.ma_ho_so = h.ma_ho_so ORDER BY p.lan_kham_thu ASC LIMIT 1
      ) dau ON TRUE
      LEFT JOIN LATERAL (
        SELECT p.dan_do FROM phienkham p WHERE p.ma_ho_so = h.ma_ho_so ORDER BY p.lan_kham_thu DESC LIMIT 1
      ) cuoi ON TRUE
      WHERE h.ma_benh_nhan = ${toDbId(patientId)}
        AND h.loai_benh_an IN ('CAP', 'MAN')
        AND COALESCE(h.ly_do_huy, '') <> 'DELETED'
      ORDER BY COALESCE(h.thoi_diem_kham_lan_dau, CURRENT_TIMESTAMP) DESC, h.ma_ho_so DESC`;
    return rows.map((r) => this.withRecordMeta(toRecord(r)));
  }

  async acceptRecord(id: number, doctorId: number): Promise<W6MedicalRecord | null> {
    const recordId = toDbId(id);
    const docId = toDbId(doctorId);
    return this.prisma.db.$transaction(async (tx) => {
      const updated = await tx.$queryRaw<{ ma_ho_so: bigint; loai_benh_an: string }[]>`
        UPDATE hosobenhan
        SET trang_thai = 'in_progress'
        WHERE ma_ho_so = ${recordId}
          AND trang_thai = 'pending'
          AND loai_benh_an IN ('CAP', 'MAN')
          AND COALESCE(ly_do_huy, '') <> 'DELETED'
        RETURNING ma_ho_so, loai_benh_an`;
      const rec = updated[0];
      if (!rec) return null;

      const existingVisits = await tx.$queryRaw<{ ma_phien_kham: bigint }[]>`
        SELECT ma_phien_kham FROM phienkham WHERE ma_ho_so = ${recordId} ORDER BY lan_kham_thu ASC LIMIT 1`;
      if (existingVisits.length === 0) {
        const visits = await tx.$queryRaw<{ ma_phien_kham: bigint }[]>`
          INSERT INTO phienkham (
            ma_ho_so, ma_bac_si, loai_benh_an, ngay_kham, lan_kham_thu
          ) VALUES (
            ${recordId}, ${docId}, ${rec.loai_benh_an}, CURRENT_DATE, 1
          )
          RETURNING ma_phien_kham`;
        const visitId = visits[0]!.ma_phien_kham;
        if (rec.loai_benh_an === 'CAP') {
          await tx.$executeRaw`
            INSERT INTO phienkhamcap (ma_phien_kham) VALUES (${visitId})`;
        } else {
          await tx.$executeRaw`
            INSERT INTO phienkhamman (ma_phien_kham) VALUES (${visitId})`;
        }
      }
      return this.findRecordInTx(tx, id);
    });
  }

  async updateRecord(
    id: number,
    changes: {
      status?: string;
      instructions?: string | null;
      assigned_doctor_id?: number | null;
      completed_at?: Date | null;
    },
  ): Promise<W6MedicalRecord | null> {
    const recordId = toDbId(id);
    return this.prisma.db.$transaction(async (tx) => {
      const curRows = await tx.$queryRaw<{ trang_thai: string; loai_benh_an: string }[]>`
        SELECT trang_thai, loai_benh_an
        FROM hosobenhan
        WHERE ma_ho_so = ${recordId}
          AND loai_benh_an IN ('CAP', 'MAN')
          AND COALESCE(ly_do_huy, '') <> 'DELETED'
        FOR UPDATE`;
      const cur = curRows[0];
      if (!cur) return null;

      if (changes.status !== undefined) {
        await tx.$executeRaw`
          UPDATE hosobenhan SET trang_thai = ${changes.status} WHERE ma_ho_so = ${recordId}`;
      }

      if (changes.assigned_doctor_id !== undefined && changes.assigned_doctor_id !== null) {
        const docId = toDbId(changes.assigned_doctor_id);
        const firstVisit = await tx.$queryRaw<{ ma_phien_kham: bigint }[]>`
          SELECT ma_phien_kham FROM phienkham
          WHERE ma_ho_so = ${recordId}
          ORDER BY lan_kham_thu ASC LIMIT 1`;
        if (firstVisit[0]) {
          await tx.$executeRaw`
            UPDATE phienkham SET ma_bac_si = ${docId} WHERE ma_phien_kham = ${firstVisit[0].ma_phien_kham}`;
        } else {
          const inserted = await tx.$queryRaw<{ ma_phien_kham: bigint }[]>`
            INSERT INTO phienkham (
              ma_ho_so, ma_bac_si, loai_benh_an, ngay_kham, lan_kham_thu
            ) VALUES (
              ${recordId}, ${docId}, ${cur.loai_benh_an}, CURRENT_DATE, 1
            )
            RETURNING ma_phien_kham`;
          const vId = inserted[0]!.ma_phien_kham;
          if (cur.loai_benh_an === 'CAP') {
            await tx.$executeRaw`INSERT INTO phienkhamcap (ma_phien_kham) VALUES (${vId})`;
          } else {
            await tx.$executeRaw`INSERT INTO phienkhamman (ma_phien_kham) VALUES (${vId})`;
          }
        }
      }

      if (changes.instructions !== undefined) {
        const lastVisit = await tx.$queryRaw<{ ma_phien_kham: bigint }[]>`
          SELECT ma_phien_kham FROM phienkham
          WHERE ma_ho_so = ${recordId}
          ORDER BY lan_kham_thu DESC LIMIT 1`;
        if (lastVisit[0]) {
          await tx.$executeRaw`
            UPDATE phienkham SET dan_do = ${changes.instructions} WHERE ma_phien_kham = ${lastVisit[0].ma_phien_kham}`;
        } else {
          await tx.$executeRaw`
            UPDATE hosobenhan SET chan_doan_ban_dau_phong_kham = ${changes.instructions} WHERE ma_ho_so = ${recordId}`;
        }
      }

      return this.findRecordInTx(tx, id);
    });
  }

  async deleteRecord(id: number): Promise<boolean> {
    const recordId = toDbId(id);
    const infoRows = await this.prisma.db.$queryRaw<{ actor_id: bigint; ma_benh_nhan: bigint }[]>`
      SELECT
        COALESCE(
          (SELECT p.ma_bac_si FROM phienkham p WHERE p.ma_ho_so = h.ma_ho_so ORDER BY p.lan_kham_thu ASC LIMIT 1),
          h.ma_benh_nhan
        ) AS actor_id,
        h.ma_benh_nhan
      FROM hosobenhan h
      WHERE h.ma_ho_so = ${recordId}
        AND h.loai_benh_an IN ('CAP', 'MAN')
        AND COALESCE(h.ly_do_huy, '') <> 'DELETED'`;
    const actor = infoRows[0];
    if (!actor) return false;

    await this.prisma.db.$executeRaw`
      DELETE FROM anhchuptonthuong
      WHERE ma_dot_ton_thuong_da IN (
        SELECT ma_dot_ton_thuong_da FROM dottonthuongda
        WHERE ma_ho_so_man = ${recordId}
           OR (ma_ho_so_man IS NULL AND ma_benh_nhan = ${actor.ma_benh_nhan})
      )`;
    await this.prisma.db.$executeRaw`
      DELETE FROM vitritonthuong
      WHERE ma_dot_ton_thuong_da IN (
        SELECT ma_dot_ton_thuong_da FROM dottonthuongda
        WHERE ma_ho_so_man = ${recordId}
           OR (ma_ho_so_man IS NULL AND ma_benh_nhan = ${actor.ma_benh_nhan})
      )`;
    await this.prisma.db.$executeRaw`
      DELETE FROM dottonthuongda
      WHERE ma_ho_so_man = ${recordId}
         OR (ma_ho_so_man IS NULL AND ma_benh_nhan = ${actor.ma_benh_nhan})`;
    await this.prisma.db.$executeRaw`
      DELETE FROM nhatkyuashangngay
      WHERE ma_ho_so_man = ${recordId}
         OR (ma_ho_so_man IS NULL AND ma_benh_nhan = ${actor.ma_benh_nhan})`;
    await this.prisma.db.$executeRaw`
      DELETE FROM nhatkyaashangngay
      WHERE ma_ho_so_man = ${recordId}
         OR (ma_ho_so_man IS NULL AND ma_benh_nhan = ${actor.ma_benh_nhan})`;

    const cancelled = await this.prisma.db.$queryRaw<{ ok: boolean }[]>`
      SELECT fn_huy_ho_so(${recordId}, ${actor.actor_id}, 'DELETED') AS ok`;
    if (cancelled[0]?.ok) return true;

    const count = await this.prisma.db.$executeRaw`
      UPDATE hosobenhan SET ly_do_huy = 'DELETED' WHERE ma_ho_so = ${recordId}`;
    return count > 0;
  }

  async listAnswers(recordId: number): Promise<W6Answer[]> {
    const rows = await this.prisma.db.$queryRaw<AnswerRow[]>`
      SELECT
        c.ma_cau_tra_loi AS id,
        p.ma_ho_so AS medical_record_id,
        q.ma_code AS question_id,
        c.loai_cau_hoi,
        c.ma_lua_chon AS question_option_id,
        c.gia_tri_chu,
        c.gia_tri_so::text AS gia_tri_so,
        c.gia_tri_ngay,
        c.gia_tri_co_khong,
        COALESCE(p.ma_nguoi_tra_loi, p.ma_benh_nhan, 0) AS answered_by,
        c.thoi_diem_cap_nhat AS updated_at
      FROM cautraloi c
      JOIN phieutraloi p ON p.ma_phieu = c.ma_phieu
      JOIN cauhoi q ON q.ma_cau_hoi = c.ma_cau_hoi
      WHERE p.ma_ho_so = ${toDbId(recordId)}
      ORDER BY c.ma_cau_tra_loi ASC`;
    return rows.map((r) => {
      const base = toAnswer(r);
      const meta = this.answerMeta.get(base.id);
      if (!meta) return base;
      return {
        ...base,
        answer_text: meta.answer_text,
        answer_value: meta.answer_value,
        answered_by: meta.answered_by,
      };
    });
  }

  async upsertAnswers(
    recordId: number,
    answeredBy: number,
    answers: {
      question_id: string;
      question_option_id: number | null;
      answer_text: string | null;
      answer_value: unknown;
    }[],
  ): Promise<number> {
    if (answers.length === 0) return 0;
    const recDbId = toDbId(recordId);
    return this.prisma.db.$transaction(async (tx) => {
      const recRows = await tx.$queryRaw<{ ma_benh_nhan: bigint }[]>`
        SELECT ma_benh_nhan FROM hosobenhan WHERE ma_ho_so = ${recDbId} LIMIT 1`;
      const patientDbId = recRows[0]?.ma_benh_nhan;
      if (!patientDbId) return 0;

      await this.writeAnswersInTx(tx, recDbId, patientDbId, answeredBy, null, answers);
      return answers.length;
    });
  }

  private async writeAnswersInTx(
    tx: Prisma.TransactionClient,
    recordId: bigint,
    patientId: bigint,
    answeredBy: number,
    templateCodeHint: string | null,
    answers: {
      question_id: string;
      question_option_id: number | null;
      answer_text: string | null;
      answer_value: unknown;
    }[],
  ): Promise<void> {
    const qCodes = [...new Set(answers.map((a) => a.question_id))];
    if (qCodes.length === 0) return;

    const templateOrder = templateCodeHint
      ? Prisma.sql`CASE WHEN m.ma_code = ${templateCodeHint} THEN 0 ELSE 1 END,`
      : Prisma.empty;
    const qMetaRows = await tx.$queryRaw<
      {
        ma_cau_hoi: bigint;
        ma_mau: bigint;
        ma_code: string;
        loai_cau_hoi: string;
        template_status: string;
        template_type: string;
      }[]
    >`
      SELECT
        q.ma_cau_hoi,
        q.ma_mau,
        q.ma_code,
        q.loai_cau_hoi,
        m.trang_thai AS template_status,
        m.loai_mau AS template_type
      FROM cauhoi q
      JOIN maubieu m ON m.ma_mau = q.ma_mau
      WHERE q.ma_code = ANY(${qCodes}::text[])
        AND m.trang_thai = 'DANG_DUNG'
      ORDER BY ${templateOrder} m.phien_ban DESC, q.ma_cau_hoi DESC`;

    const qByCode = new Map<string, (typeof qMetaRows)[number]>();
    for (const row of qMetaRows) {
      if (!qByCode.has(row.ma_code)) qByCode.set(row.ma_code, row);
    }

    const phieuByForm = new Map<string, bigint>();
    const resolvePhieu = async (formId: bigint, templateType: string): Promise<bigint> => {
      const key = String(formId);
      const cached = phieuByForm.get(key);
      if (cached !== undefined) return cached;

      const existing = await tx.$queryRaw<{ ma_phieu: bigint }[]>`
        SELECT ma_phieu FROM phieutraloi
        WHERE ma_ho_so = ${recordId} AND ma_mau = ${formId}
        ORDER BY ma_phieu DESC LIMIT 1`;
      if (existing[0]) {
        phieuByForm.set(key, existing[0].ma_phieu);
        return existing[0].ma_phieu;
      }

      let visitId: bigint | null = null;
      if (templateType === 'BENH_AN') {
        const visits = await tx.$queryRaw<{ ma_phien_kham: bigint; ma_bac_si: bigint }[]>`
          SELECT ma_phien_kham, ma_bac_si FROM phienkham
          WHERE ma_ho_so = ${recordId} ORDER BY lan_kham_thu ASC LIMIT 1`;
        if (!visits[0]) throw new Error('BENH_AN phieutraloi requires an existing visit');
        visitId = visits[0].ma_phien_kham;
        await tx.$executeRaw`SELECT set_config('mayday.ma_nguoi', ${String(visits[0].ma_bac_si)}, true)`;
      }

      const inserted = await tx.$queryRaw<{ ma_phieu: bigint }[]>`
        INSERT INTO phieutraloi (
          ma_mau, ma_benh_nhan, ma_ho_so, ma_nguoi_tra_loi, ma_phien_kham, trang_thai
        ) VALUES (
          ${formId}, ${patientId}, ${recordId}, ${toDbId(answeredBy)}, ${visitId}, 'DANG_TRA_LOI'
        )
        RETURNING ma_phieu`;
      phieuByForm.set(key, inserted[0]!.ma_phieu);
      return inserted[0]!.ma_phieu;
    };

    for (const ans of answers) {
      const meta = qByCode.get(ans.question_id);
      if (!meta) continue;
      const phieuId = await resolvePhieu(meta.ma_mau, meta.template_type);

      await tx.$executeRaw`
        DELETE FROM cautraloi WHERE ma_phieu = ${phieuId} AND ma_cau_hoi = ${meta.ma_cau_hoi}`;

      let valText: string | null = null;
      let valNum: number | null = null;
      let valDate: string | null = null;
      let valBool: boolean | null = null;
      let valOpt: bigint | null = null;
      const multiOpts: bigint[] = [];

      if (meta.loai_cau_hoi === 'CHU') {
        const txt =
          ans.answer_text !== null
            ? ans.answer_text
            : ans.answer_value !== null && ans.answer_value !== undefined
              ? typeof ans.answer_value === 'string'
                ? ans.answer_value
                : JSON.stringify(ans.answer_value)
              : null;
        if (txt === null) continue;
        valText = txt;
      } else if (meta.loai_cau_hoi === 'SO') {
        const n = Number(ans.answer_value ?? ans.answer_text);
        valNum = Number.isFinite(n) ? n : 0;
      } else if (meta.loai_cau_hoi === 'NGAY') {
        const d = scalarToText(ans.answer_text, ans.answer_value);
        if (!d) continue;
        valDate = d;
      } else if (meta.loai_cau_hoi === 'CO_KHONG') {
        const raw = ans.answer_value ?? ans.answer_text;
        valBool = raw === true || raw === 'true' || raw === '1' || raw === 1;
      } else if (meta.loai_cau_hoi === 'CHON_MOT') {
        if (ans.question_option_id !== null) {
          valOpt = toDbId(ans.question_option_id);
        } else {
          const code = scalarToText(ans.answer_text, ans.answer_value);
          const opt = await tx.$queryRaw<{ ma_lua_chon: bigint }[]>`
            SELECT ma_lua_chon FROM luachon
            WHERE ma_cau_hoi = ${meta.ma_cau_hoi} AND ma_code = ${code} LIMIT 1`;
          valOpt = opt[0]?.ma_lua_chon ?? null;
        }
        if (valOpt === null) continue;
      } else if (meta.loai_cau_hoi === 'CHON_NHIEU') {
        if (ans.question_option_id !== null) {
          multiOpts.push(toDbId(ans.question_option_id));
        } else if (Array.isArray(ans.answer_value)) {
          const codes = ans.answer_value.map((v) => String(v));
          const opts = await tx.$queryRaw<{ ma_lua_chon: bigint }[]>`
            SELECT ma_lua_chon FROM luachon
            WHERE ma_cau_hoi = ${meta.ma_cau_hoi} AND ma_code = ANY(${codes}::text[])`;
          for (const o of opts) multiOpts.push(o.ma_lua_chon);
        }
      }

      const [ctl] = await tx.$queryRaw<{ ma_cau_tra_loi: bigint }[]>`
        INSERT INTO cautraloi (
          ma_phieu,
          ma_mau,
          ma_cau_hoi,
          loai_cau_hoi,
          gia_tri_chu,
          gia_tri_so,
          gia_tri_ngay,
          gia_tri_co_khong,
          ma_lua_chon
        ) VALUES (
          ${phieuId},
          ${meta.ma_mau},
          ${meta.ma_cau_hoi},
          ${meta.loai_cau_hoi},
          ${valText},
          ${valNum},
          ${valDate}::date,
          ${valBool},
          ${valOpt}
        )
        RETURNING ma_cau_tra_loi`;
      if (ctl) {
        this.answerMeta.set(Number(ctl.ma_cau_tra_loi), {
          answer_text: ans.answer_text,
          answer_value: ans.answer_value ?? null,
          answered_by: answeredBy,
        });
      }
      if (meta.loai_cau_hoi === 'CHON_NHIEU' && ctl) {
        for (const optId of multiOpts) {
          await tx.$executeRaw`
            INSERT INTO cautraloiluachon (ma_cau_tra_loi, ma_cau_hoi, loai_cau_hoi, ma_lua_chon)
            VALUES (${ctl.ma_cau_tra_loi}, ${meta.ma_cau_hoi}, 'CHON_NHIEU', ${optId})
            ON CONFLICT DO NOTHING`;
        }
      }
    }
  }
}
