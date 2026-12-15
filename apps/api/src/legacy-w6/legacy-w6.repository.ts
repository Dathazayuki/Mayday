import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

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
  question_option_id: bigint | null;
  answer_text: string | null;
  answer_value: unknown;
  answered_by: bigint;
  created_at: Date;
  updated_at: Date;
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
  return {
    id: Number(r.id),
    medical_record_id: Number(r.medical_record_id),
    question_id: r.question_id,
    question_option_id: r.question_option_id === null ? null : Number(r.question_option_id),
    answer_text: r.answer_text,
    answer_value: r.answer_value ?? null,
    answered_by: Number(r.answered_by),
    created_at: r.created_at.toISOString(),
    updated_at: r.updated_at.toISOString(),
  };
}

@Injectable()
export class LegacyW6Repository {
  private ready?: Promise<void>;

  constructor(private readonly prisma: PrismaService) {}

  async ensureTables(): Promise<void> {
    if (!this.ready) {
      this.ready = this.createTables().catch((err: unknown) => {
        this.ready = undefined;
        throw err;
      });
    }
    await this.ready;
  }

  private async createTables(): Promise<void> {
    const db = this.prisma.db;
    await db.$executeRaw`
      CREATE TABLE IF NOT EXISTS w6_screening_questions (
        question_id VARCHAR(64) PRIMARY KEY,
        question_text VARCHAR(500) NOT NULL,
        type_question VARCHAR(30) NOT NULL DEFAULT 'single_choice',
        is_required BOOLEAN NOT NULL DEFAULT TRUE,
        sort_order INTEGER NOT NULL DEFAULT 1
      )`;
    await db.$executeRaw`
      CREATE TABLE IF NOT EXISTS w6_screening_options (
        id BIGSERIAL PRIMARY KEY,
        question_id VARCHAR(64) NOT NULL REFERENCES w6_screening_questions(question_id) ON DELETE CASCADE,
        option_text VARCHAR(255) NOT NULL,
        option_value VARCHAR(100) NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 1
      )`;
    await db.$executeRaw`
      CREATE TABLE IF NOT EXISTS w6_screening_rules (
        id BIGSERIAL PRIMARY KEY,
        match_key TEXT NOT NULL UNIQUE,
        template_id VARCHAR(50) NOT NULL
      )`;
    await db.$executeRaw`
      CREATE TABLE IF NOT EXISTS w6_medical_records (
        medical_record_id BIGSERIAL PRIMARY KEY,
        patient_id BIGINT NOT NULL REFERENCES nguoi(ma_nguoi) ON DELETE CASCADE,
        template_id VARCHAR(50) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        assigned_doctor_id BIGINT REFERENCES nguoi(ma_nguoi) ON DELETE SET NULL,
        created_by BIGINT NOT NULL REFERENCES nguoi(ma_nguoi) ON DELETE CASCADE,
        instructions TEXT,
        completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`;
    await db.$executeRaw`
      CREATE TABLE IF NOT EXISTS w6_medical_record_answers (
        id BIGSERIAL PRIMARY KEY,
        medical_record_id BIGINT NOT NULL REFERENCES w6_medical_records(medical_record_id) ON DELETE CASCADE,
        question_id VARCHAR(50) NOT NULL,
        question_option_id BIGINT,
        answer_text TEXT,
        answer_value JSONB,
        answered_by BIGINT NOT NULL REFERENCES nguoi(ma_nguoi) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`;
    await db.$executeRaw`
      ALTER TABLE w6_medical_record_answers
      DROP CONSTRAINT IF EXISTS w6_medical_record_answers_medical_record_id_question_id_key`;
  }

  async listScreeningQuestions(): Promise<W6ScreeningQuestion[]> {
    await this.ensureTables();
    const qs = await this.prisma.db.$queryRaw<
      { question_id: string; question_text: string; type_question: string; is_required: boolean }[]
    >`SELECT question_id, question_text, type_question, is_required FROM w6_screening_questions ORDER BY sort_order ASC, question_id ASC`;
    const opts = await this.prisma.db.$queryRaw<
      { id: bigint; question_id: string; option_text: string; option_value: string }[]
    >`SELECT id, question_id, option_text, option_value FROM w6_screening_options ORDER BY sort_order ASC, id ASC`;
    const byQ = new Map<string, W6ScreeningOption[]>();
    for (const o of opts) {
      const list = byQ.get(o.question_id) ?? [];
      list.push({ id: Number(o.id), option_text: o.option_text, option_value: o.option_value });
      byQ.set(o.question_id, list);
    }
    return qs.map((q) => ({
      question_id: q.question_id,
      question_text: q.question_text,
      type_question: q.type_question,
      is_required: q.is_required,
      options: byQ.get(q.question_id) ?? [],
    }));
  }

  async findRuleTemplate(matchKey: string): Promise<{ template_id: string; template_name: string } | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<{ template_id: string; name: string }[]>`
      SELECT r.template_id, t.name
      FROM w6_screening_rules r
      JOIN w4_templates t ON t.code_template = r.template_id
      WHERE r.match_key = ${matchKey} AND t.is_active = '1'
      LIMIT 1`;
    if (!rows[0]) return null;
    return { template_id: rows[0].template_id, template_name: rows[0].name };
  }

  async getTemplate(code: string): Promise<{ code_template: string; name: string; is_active: string } | null> {
    await this.ensureTables();
    const exists = await this.prisma.db.$queryRaw<{ t: string | null }[]>`
      SELECT to_regclass('w4_templates')::text AS t`;
    if (!exists[0]?.t) return null;
    const rows = await this.prisma.db.$queryRaw<
      { code_template: string; name: string; is_active: string }[]
    >`SELECT code_template, name, is_active FROM w4_templates WHERE code_template = ${code}`;
    return rows[0] ?? null;
  }

  async getQuestionInfo(questionId: string): Promise<{ question_id: string; code_template: string } | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<{ question_id: string; code_template: string }[]>`
      SELECT q.question_id, s.code_template
      FROM w4_template_questions q
      JOIN w4_template_sections s ON s.section_id = q.section_id
      WHERE q.question_id = ${questionId}`;
    return rows[0] ?? null;
  }

  async getOptionInfo(optionId: number): Promise<{ option_id: number; question_id: string } | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<{ option_id: bigint; question_id: string }[]>`
      SELECT option_id, question_id FROM w4_template_options WHERE option_id = ${BigInt(optionId)}`;
    return rows[0] ? { option_id: Number(rows[0].option_id), question_id: rows[0].question_id } : null;
  }

  async getUserRole(userId: number): Promise<{ user_id: number; full_name: string; role_name: string } | null> {
    const rows = await this.prisma.db.$queryRaw<{ ma_nguoi: bigint; ho_ten: string; ten_vai_tro: string }[]>`
      SELECT n.ma_nguoi, n.ho_ten, v.ten_vai_tro
      FROM taikhoan t
      JOIN nguoi n ON n.ma_nguoi = t.ma_nguoi
      JOIN vaitro v ON v.ma_vai_tro = t.ma_vai_tro
      WHERE n.ma_nguoi = ${BigInt(userId)}
        AND NOT EXISTS (SELECT 1 FROM deleted_users d WHERE d.ma_nguoi = n.ma_nguoi)`;
    return rows[0]
      ? { user_id: Number(rows[0].ma_nguoi), full_name: rows[0].ho_ten, role_name: rows[0].ten_vai_tro }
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
    await this.ensureTables();
    return this.prisma.db.$transaction(async (tx) => {
      const recs = await tx.$queryRaw<RecordRow[]>`
        INSERT INTO w6_medical_records (patient_id, template_id, status, assigned_doctor_id, created_by)
        VALUES (
          ${BigInt(input.patientId)},
          ${input.templateId},
          ${input.status},
          ${input.assignedDoctorId === null ? null : BigInt(input.assignedDoctorId)},
          ${BigInt(input.createdBy)}
        )
        RETURNING *`;
      const rec = recs[0]!;
      for (const a of input.answers) {
        const jsonStr = a.answer_value !== null && a.answer_value !== undefined ? JSON.stringify(a.answer_value) : null;
        await tx.$executeRaw`
          INSERT INTO w6_medical_record_answers
            (medical_record_id, question_id, question_option_id, answer_text, answer_value, answered_by)
          VALUES (
            ${rec.medical_record_id},
            ${a.question_id},
            ${a.question_option_id === null ? null : BigInt(a.question_option_id)},
            ${a.answer_text},
            ${jsonStr}::jsonb,
            ${BigInt(input.createdBy)}
          )`;
      }
      return toRecord(rec);
    });
  }

  async findRecord(id: number): Promise<W6MedicalRecord | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<RecordRow[]>`
      SELECT * FROM w6_medical_records WHERE medical_record_id = ${BigInt(id)}`;
    return rows[0] ? toRecord(rows[0]) : null;
  }

  async listRecords(filter: {
    patientId?: number;
    status?: string;
    skip: number;
    take: number;
  }): Promise<{ items: W6MedicalRecord[]; total: number }> {
    await this.ensureTables();
    const pId = filter.patientId === undefined ? null : BigInt(filter.patientId);
    const st = filter.status ?? null;
    const [rows, countRows] = await Promise.all([
      this.prisma.db.$queryRaw<RecordRow[]>`
        SELECT * FROM w6_medical_records
        WHERE (${pId}::bigint IS NULL OR patient_id = ${pId})
          AND (${st}::text IS NULL OR status = ${st})
        ORDER BY medical_record_id DESC
        OFFSET ${filter.skip} LIMIT ${filter.take}`,
      this.prisma.db.$queryRaw<{ count: bigint }[]>`
        SELECT count(*)::bigint AS count FROM w6_medical_records
        WHERE (${pId}::bigint IS NULL OR patient_id = ${pId})
          AND (${st}::text IS NULL OR status = ${st})`,
    ]);
    return { items: rows.map(toRecord), total: Number(countRows[0]?.count ?? 0) };
  }

  async listByPatient(patientId: number): Promise<W6MedicalRecord[]> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<RecordRow[]>`
      SELECT * FROM w6_medical_records
      WHERE patient_id = ${BigInt(patientId)}
      ORDER BY medical_record_id DESC`;
    return rows.map(toRecord);
  }

  async acceptRecord(id: number, doctorId: number): Promise<W6MedicalRecord | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<RecordRow[]>`
      UPDATE w6_medical_records
      SET status = 'in_progress', assigned_doctor_id = ${BigInt(doctorId)}, updated_at = CURRENT_TIMESTAMP
      WHERE medical_record_id = ${BigInt(id)} AND status = 'pending'
      RETURNING *`;
    return rows[0] ? toRecord(rows[0]) : null;
  }

  async updateRecord(
    id: number,
    changes: { status?: string; instructions?: string | null; assigned_doctor_id?: number | null; completed_at?: Date | null },
  ): Promise<W6MedicalRecord | null> {
    await this.ensureTables();
    const current = await this.findRecord(id);
    if (!current) return null;
    const nextStatus = changes.status ?? current.status;
    const nextInstructions = changes.instructions !== undefined ? changes.instructions : current.instructions;
    const nextDoctor =
      changes.assigned_doctor_id !== undefined ? changes.assigned_doctor_id : current.assigned_doctor_id;
    const nextCompleted =
      changes.completed_at !== undefined
        ? changes.completed_at
        : nextStatus === 'completed'
          ? new Date()
          : current.completed_at
            ? new Date(current.completed_at)
            : null;
    const rows = await this.prisma.db.$queryRaw<RecordRow[]>`
      UPDATE w6_medical_records
      SET status = ${nextStatus},
          instructions = ${nextInstructions},
          assigned_doctor_id = ${nextDoctor === null ? null : BigInt(nextDoctor)},
          completed_at = ${nextCompleted},
          updated_at = CURRENT_TIMESTAMP
      WHERE medical_record_id = ${BigInt(id)}
      RETURNING *`;
    return rows[0] ? toRecord(rows[0]) : null;
  }

  async deleteRecord(id: number): Promise<boolean> {
    await this.ensureTables();
    const recordId = BigInt(id);
    const tables = await this.prisma.db.$queryRaw<
      {
        has_w8_ep: boolean;
        has_w9_photo: boolean;
        has_w9_ans_img: boolean;
        has_w9_uas7: boolean;
      }[]
    >`
      SELECT
        to_regclass('public.w8_lesion_episodes') IS NOT NULL AS has_w8_ep,
        to_regclass('public.w9_lesion_photos') IS NOT NULL AS has_w9_photo,
        to_regclass('public.w9_answer_images') IS NOT NULL AS has_w9_ans_img,
        to_regclass('public.w9_uas7_scores') IS NOT NULL AS has_w9_uas7`;
    const t = tables[0];
    if (t?.has_w9_photo && t?.has_w8_ep) {
      await this.prisma.db.$executeRaw`
        DELETE FROM w9_lesion_photos
        WHERE episode_id IN (SELECT episode_id FROM w8_lesion_episodes WHERE medical_record_id = ${recordId})`;
    }
    if (t?.has_w8_ep) {
      await this.prisma.db.$executeRaw`
        DELETE FROM w8_lesion_episodes WHERE medical_record_id = ${recordId}`;
    }
    if (t?.has_w9_ans_img) {
      await this.prisma.db.$executeRaw`
        DELETE FROM w9_answer_images
        WHERE answer_id IN (SELECT id FROM w6_medical_record_answers WHERE medical_record_id = ${recordId})`;
    }
    if (t?.has_w9_uas7) {
      await this.prisma.db.$executeRaw`
        DELETE FROM w9_uas7_scores WHERE medical_record_id = ${recordId}`;
    }
    const count = await this.prisma.db.$executeRaw`
      DELETE FROM w6_medical_records WHERE medical_record_id = ${recordId}`;
    return count > 0;
  }

  async listAnswers(recordId: number): Promise<W6Answer[]> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<AnswerRow[]>`
      SELECT * FROM w6_medical_record_answers
      WHERE medical_record_id = ${BigInt(recordId)}
      ORDER BY id ASC`;
    return rows.map(toAnswer);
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
    await this.ensureTables();
    return this.prisma.db.$transaction(async (tx) => {
      const qIds = [...new Set(answers.map((a) => a.question_id))];
      if (qIds.length > 0) {
        await tx.$executeRaw`
          DELETE FROM w6_medical_record_answers
          WHERE medical_record_id = ${BigInt(recordId)}
            AND question_id = ANY(${qIds}::text[])`;
      }
      for (const a of answers) {
        const jsonStr = a.answer_value !== null && a.answer_value !== undefined ? JSON.stringify(a.answer_value) : null;
        await tx.$executeRaw`
          INSERT INTO w6_medical_record_answers
            (medical_record_id, question_id, question_option_id, answer_text, answer_value, answered_by)
          VALUES (
            ${BigInt(recordId)},
            ${a.question_id},
            ${a.question_option_id === null ? null : BigInt(a.question_option_id)},
            ${a.answer_text},
            ${jsonStr}::jsonb,
            ${BigInt(answeredBy)}
          )`;
      }
      await tx.$executeRaw`
        UPDATE w6_medical_records SET updated_at = CURRENT_TIMESTAMP WHERE medical_record_id = ${BigInt(recordId)}`;
      return answers.length;
    });
  }
}
