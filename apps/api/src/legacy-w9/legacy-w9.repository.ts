import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

export interface W9AttachmentRecord {
  id: string;
  attachment_id: string;
  user_id: string;
  medical_record_id: string | null;
  question_id: string | null;
  category: string | null;
  description: string | null;
  file_name: string;
  file_type: string;
  media_type: string;
  file_size: number;
  file_url: string;
  created_at: string;
  updated_at: string;
}

export interface W9PhotoRecord {
  id: string;
  photo_id: string;
  episode_id: string;
  location_id: string | null;
  lesion_location_id: string | null;
  attachment_id: string;
  file_url: string;
  milestone: string;
  itch_score: number | null;
  hives_count: number | null;
  annotated_url: string | null;
  taken_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface W9AnswerImageRecord {
  id: string;
  answer_image_id: string;
  answer_id: string;
  attachment_id: string;
  file_url: string;
  created_at: string;
}

export interface W9Uas7Record {
  id: string;
  uas7_id: string;
  patient_id: string;
  medical_record_id: string;
  score_date: string;
  iss7: string;
  hss7: string;
  total_score: string;
  note: string | null;
  created_at: string;
  updated_at: string;
}

interface AttachmentRow {
  attachment_id: bigint;
  user_id: bigint;
  medical_record_id: bigint | null;
  question_id: string | null;
  category: string | null;
  description: string | null;
  file_name: string;
  file_type: string;
  media_type: string;
  file_size: number;
  file_url: string;
  file_data: Buffer;
  created_at: Date;
  updated_at: Date;
}

interface PhotoRow {
  photo_id: bigint;
  episode_id: bigint;
  lesion_location_id: bigint | null;
  attachment_id: bigint;
  file_url: string;
  milestone: string;
  itch_score: number | null;
  hives_count: number | null;
  annotated_url: string | null;
  taken_at: string | null;
  created_at: Date;
  updated_at: Date;
}

interface AnswerImageRow {
  id: bigint;
  answer_id: bigint;
  attachment_id: bigint;
  file_url: string;
  created_at: Date;
}

interface Uas7Row {
  id: bigint;
  patient_id: bigint;
  medical_record_id: bigint;
  score_date: string;
  iss7: number;
  hss7: number;
  note: string | null;
  created_at: Date;
  updated_at: Date;
}

function toAttachment(r: AttachmentRow): W9AttachmentRecord {
  const id = String(r.attachment_id);
  return {
    id,
    attachment_id: id,
    user_id: String(r.user_id),
    medical_record_id: r.medical_record_id === null ? null : String(r.medical_record_id),
    question_id: r.question_id,
    category: r.category,
    description: r.description,
    file_name: r.file_name,
    file_type: r.file_type,
    media_type: r.media_type,
    file_size: r.file_size,
    file_url: r.file_url,
    created_at: r.created_at.toISOString(),
    updated_at: r.updated_at.toISOString(),
  };
}

function toPhoto(r: PhotoRow): W9PhotoRecord {
  const id = String(r.photo_id);
  const loc = r.lesion_location_id === null ? null : String(r.lesion_location_id);
  return {
    id,
    photo_id: id,
    episode_id: String(r.episode_id),
    location_id: loc,
    lesion_location_id: loc,
    attachment_id: String(r.attachment_id),
    file_url: r.file_url,
    attachment: {
      attachment_id: String(r.attachment_id),
      file_url: r.file_url,
    },
    milestone: r.milestone,
    itch_score: r.itch_score,
    hives_count: r.hives_count,
    annotated_url: r.annotated_url,
    taken_at: r.taken_at,
    created_at: r.created_at.toISOString(),
    updated_at: r.updated_at.toISOString(),
  } as W9PhotoRecord;
}

function toAnswerImage(r: AnswerImageRow): W9AnswerImageRecord {
  const id = String(r.id);
  return {
    id,
    answer_image_id: id,
    answer_id: String(r.answer_id),
    attachment_id: String(r.attachment_id),
    file_url: r.file_url,
    created_at: r.created_at.toISOString(),
  };
}

function toUas7(r: Uas7Row): W9Uas7Record {
  const id = String(r.id);
  return {
    id,
    uas7_id: id,
    patient_id: String(r.patient_id),
    medical_record_id: String(r.medical_record_id),
    score_date: r.score_date,
    iss7: String(r.iss7),
    hss7: String(r.hss7),
    total_score: String(r.iss7 + r.hss7),
    note: r.note,
    created_at: r.created_at.toISOString(),
    updated_at: r.updated_at.toISOString(),
  };
}

@Injectable()
export class LegacyW9Repository {
  private ready?: Promise<void>;

  constructor(private readonly prisma: PrismaService) {}

  async ensureTables(): Promise<void> {
    if (!this.ready) {
      this.ready = this.createTables().catch(async (err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('pg_type_typname_nsp_index') || msg.includes('23505')) {
          await this.createTables();
          return;
        }
        this.ready = undefined;
        throw err;
      });
    }
    await this.ready;
  }

  private async createTables(): Promise<void> {
    const db = this.prisma.db;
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
      CREATE TABLE IF NOT EXISTS w8_lesion_episodes (
        episode_id BIGSERIAL PRIMARY KEY,
        medical_record_id BIGINT NOT NULL REFERENCES w6_medical_records(medical_record_id) ON DELETE CASCADE,
        patient_id BIGINT NOT NULL REFERENCES nguoi(ma_nguoi) ON DELETE CASCADE,
        name VARCHAR(255) NOT NULL,
        occurred_at TEXT,
        context_tags TEXT,
        context_other TEXT,
        medication_name VARCHAR(255),
        medication_taken_ago VARCHAR(50),
        medication_unit VARCHAR(50),
        description TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`;
    await db.$executeRaw`
      CREATE TABLE IF NOT EXISTS w8_lesion_locations (
        lesion_location_id BIGSERIAL PRIMARY KEY,
        episode_id BIGINT NOT NULL REFERENCES w8_lesion_episodes(episode_id) ON DELETE CASCADE,
        body_part VARCHAR(100) NOT NULL,
        occurred_at TEXT,
        context_tags TEXT,
        context_other TEXT,
        medication_name VARCHAR(255),
        medication_taken_ago VARCHAR(50),
        medication_unit VARCHAR(50),
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`;
    await db.$executeRaw`
      CREATE TABLE IF NOT EXISTS w9_image_attachments (
        attachment_id BIGSERIAL PRIMARY KEY,
        user_id BIGINT NOT NULL REFERENCES nguoi(ma_nguoi) ON DELETE CASCADE,
        medical_record_id BIGINT,
        question_id VARCHAR(50),
        category VARCHAR(100),
        description TEXT,
        file_name VARCHAR(255) NOT NULL,
        file_type VARCHAR(100) NOT NULL,
        media_type VARCHAR(50) NOT NULL DEFAULT 'image',
        file_size INTEGER NOT NULL,
        file_url TEXT NOT NULL,
        file_data BYTEA NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`;
    await db.$executeRaw`
      ALTER TABLE w9_image_attachments
      DROP CONSTRAINT IF EXISTS w9_image_attachments_medical_record_id_fkey`;
    await db.$executeRaw`
      CREATE TABLE IF NOT EXISTS w9_lesion_photos (
        photo_id BIGSERIAL PRIMARY KEY,
        episode_id BIGINT NOT NULL REFERENCES w8_lesion_episodes(episode_id) ON DELETE CASCADE,
        lesion_location_id BIGINT REFERENCES w8_lesion_locations(lesion_location_id) ON DELETE CASCADE,
        attachment_id BIGINT NOT NULL REFERENCES w9_image_attachments(attachment_id) ON DELETE CASCADE,
        file_url TEXT NOT NULL,
        milestone VARCHAR(20) NOT NULL DEFAULT 'normal',
        itch_score INTEGER,
        hives_count INTEGER,
        annotated_url TEXT,
        taken_at TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`;
    await db.$executeRaw`
      CREATE TABLE IF NOT EXISTS w9_answer_images (
        id BIGSERIAL PRIMARY KEY,
        answer_id BIGINT NOT NULL REFERENCES w6_medical_record_answers(id) ON DELETE CASCADE,
        attachment_id BIGINT NOT NULL REFERENCES w9_image_attachments(attachment_id) ON DELETE CASCADE,
        file_url TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (answer_id, attachment_id)
      )`;
    await db.$executeRaw`
      CREATE TABLE IF NOT EXISTS w9_uas7_scores (
        id BIGSERIAL PRIMARY KEY,
        patient_id BIGINT NOT NULL REFERENCES nguoi(ma_nguoi) ON DELETE CASCADE,
        medical_record_id BIGINT NOT NULL REFERENCES w6_medical_records(medical_record_id) ON DELETE CASCADE,
        score_date VARCHAR(10) NOT NULL,
        iss7 INTEGER NOT NULL,
        hss7 INTEGER NOT NULL,
        note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (patient_id, score_date)
      )`;
  }

  // ---- Attachments ----

  async createAttachment(input: {
    userId: number;
    medicalRecordId: number | null;
    questionId: string | null;
    category: string | null;
    description: string | null;
    fileName: string;
    fileType: string;
    fileSize: number;
    fileData: Buffer;
  }): Promise<W9AttachmentRecord> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<AttachmentRow[]>`
      INSERT INTO w9_image_attachments (
        user_id, medical_record_id, question_id, category, description,
        file_name, file_type, media_type, file_size, file_url, file_data
      ) VALUES (
        ${BigInt(input.userId)},
        ${input.medicalRecordId === null ? null : BigInt(input.medicalRecordId)},
        ${input.questionId}, ${input.category}, ${input.description},
        ${input.fileName}, ${input.fileType}, 'image', ${input.fileSize}, '', ${input.fileData}
      ) RETURNING *`;
    const row = rows[0]!;
    const url = `/api/image-attachments/view/${row.attachment_id}`;
    const updated = await this.prisma.db.$queryRaw<AttachmentRow[]>`
      UPDATE w9_image_attachments SET file_url = ${url} WHERE attachment_id = ${row.attachment_id} RETURNING *`;
    return toAttachment(updated[0]!);
  }

  async findAttachment(id: number): Promise<(W9AttachmentRecord & { file_data: Buffer }) | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<AttachmentRow[]>`
      SELECT * FROM w9_image_attachments WHERE attachment_id = ${BigInt(id)}`;
    if (!rows[0]) return null;
    return { ...toAttachment(rows[0]), file_data: Buffer.from(rows[0].file_data) };
  }

  async listAttachmentsByUser(userId: number): Promise<W9AttachmentRecord[]> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<AttachmentRow[]>`
      SELECT attachment_id, user_id, medical_record_id, question_id, category, description,
             file_name, file_type, media_type, file_size, file_url, ''::bytea AS file_data, created_at, updated_at
      FROM w9_image_attachments
      WHERE user_id = ${BigInt(userId)}
      ORDER BY attachment_id DESC`;
    return rows.map(toAttachment);
  }

  async isAttachmentReferenced(id: number): Promise<boolean> {
    await this.ensureTables();
    const [p, a] = await Promise.all([
      this.prisma.db.$queryRaw<{ photo_id: bigint }[]>`
        SELECT p.photo_id
        FROM w9_lesion_photos p
        JOIN w8_lesion_episodes e ON e.episode_id = p.episode_id
        LEFT JOIN w6_medical_records r ON r.medical_record_id = e.medical_record_id
        LEFT JOIN hosobenhan h ON h.ma_ho_so = e.medical_record_id
        WHERE p.attachment_id = ${BigInt(id)}
          AND (r.medical_record_id IS NOT NULL OR h.ma_ho_so IS NOT NULL)
        LIMIT 1`,
      this.prisma.db.$queryRaw<{ id: bigint }[]>`
        SELECT ai.id
        FROM w9_answer_images ai
        JOIN w6_medical_record_answers a ON a.id = ai.answer_id
        JOIN w6_medical_records r ON r.medical_record_id = a.medical_record_id
        WHERE ai.attachment_id = ${BigInt(id)}
        LIMIT 1`,
    ]);
    return p.length > 0 || a.length > 0;
  }

  async deleteAttachment(id: number): Promise<boolean> {
    await this.ensureTables();
    const count = await this.prisma.db.$executeRaw`
      DELETE FROM w9_image_attachments WHERE attachment_id = ${BigInt(id)}`;
    return count > 0;
  }

  // ---- Photos ----

  async createPhoto(input: {
    episodeId: number;
    locationId: number | null;
    attachmentId: number;
    fileUrl: string;
    milestone: string;
    itchScore: number | null;
    hivesCount: number | null;
    annotatedUrl: string | null;
    takenAt: string | null;
  }): Promise<W9PhotoRecord> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<PhotoRow[]>`
      INSERT INTO w9_lesion_photos (
        episode_id, lesion_location_id, attachment_id, file_url, milestone,
        itch_score, hives_count, annotated_url, taken_at
      ) VALUES (
        ${BigInt(input.episodeId)},
        ${input.locationId === null ? null : BigInt(input.locationId)},
        ${BigInt(input.attachmentId)},
        ${input.fileUrl}, ${input.milestone},
        ${input.itchScore}, ${input.hivesCount}, ${input.annotatedUrl}, ${input.takenAt}
      ) RETURNING *`;
    return toPhoto(rows[0]!);
  }

  async findPhoto(id: number): Promise<W9PhotoRecord | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<PhotoRow[]>`
      SELECT * FROM w9_lesion_photos WHERE photo_id = ${BigInt(id)}`;
    return rows[0] ? toPhoto(rows[0]) : null;
  }

  async listPhotosByLocation(locationId: number): Promise<W9PhotoRecord[]> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<PhotoRow[]>`
      SELECT * FROM w9_lesion_photos WHERE lesion_location_id = ${BigInt(locationId)} ORDER BY photo_id ASC`;
    return rows.map(toPhoto);
  }

  async updatePhotoMilestone(
    id: number,
    changes: Partial<{
      milestone: string;
      itch_score: number | null;
      hives_count: number | null;
      annotated_url: string | null;
      taken_at: string | null;
    }>,
  ): Promise<W9PhotoRecord | null> {
    await this.ensureTables();
    const cur = await this.findPhoto(id);
    if (!cur) return null;
    const rows = await this.prisma.db.$queryRaw<PhotoRow[]>`
      UPDATE w9_lesion_photos
      SET milestone = ${changes.milestone !== undefined ? changes.milestone : cur.milestone},
          itch_score = ${changes.itch_score !== undefined ? changes.itch_score : cur.itch_score},
          hives_count = ${changes.hives_count !== undefined ? changes.hives_count : cur.hives_count},
          annotated_url = ${changes.annotated_url !== undefined ? changes.annotated_url : cur.annotated_url},
          taken_at = ${changes.taken_at !== undefined ? changes.taken_at : cur.taken_at},
          updated_at = CURRENT_TIMESTAMP
      WHERE photo_id = ${BigInt(id)}
      RETURNING *`;
    return rows[0] ? toPhoto(rows[0]) : null;
  }

  async deletePhoto(id: number): Promise<boolean> {
    await this.ensureTables();
    const count = await this.prisma.db.$executeRaw`
      DELETE FROM w9_lesion_photos WHERE photo_id = ${BigInt(id)}`;
    return count > 0;
  }

  // ---- Answer Images ----

  async findAnswerWithRecord(answerId: number): Promise<{
    answer_id: number;
    medical_record_id: number;
    patient_id: number;
    status: string;
  } | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<
      { id: bigint; medical_record_id: bigint; patient_id: bigint; status: string }[]
    >`
      SELECT a.id, a.medical_record_id, r.patient_id, r.status
      FROM w6_medical_record_answers a
      JOIN w6_medical_records r ON r.medical_record_id = a.medical_record_id
      WHERE a.id = ${BigInt(answerId)}`;
    return rows[0]
      ? {
          answer_id: Number(rows[0].id),
          medical_record_id: Number(rows[0].medical_record_id),
          patient_id: Number(rows[0].patient_id),
          status: rows[0].status,
        }
      : null;
  }

  async countAnswerImages(answerId: number): Promise<number> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<{ count: bigint }[]>`
      SELECT count(*)::bigint AS count FROM w9_answer_images WHERE answer_id = ${BigInt(answerId)}`;
    return Number(rows[0]?.count ?? 0);
  }

  async answerImageExists(answerId: number, attachmentId: number): Promise<boolean> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<{ id: bigint }[]>`
      SELECT id FROM w9_answer_images WHERE answer_id = ${BigInt(answerId)} AND attachment_id = ${BigInt(attachmentId)}`;
    return rows.length > 0;
  }

  async createAnswerImage(answerId: number, attachmentId: number, fileUrl: string): Promise<W9AnswerImageRecord> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<AnswerImageRow[]>`
      INSERT INTO w9_answer_images (answer_id, attachment_id, file_url)
      VALUES (${BigInt(answerId)}, ${BigInt(attachmentId)}, ${fileUrl})
      RETURNING *`;
    return toAnswerImage(rows[0]!);
  }

  async listAnswerImages(answerId: number): Promise<W9AnswerImageRecord[]> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<AnswerImageRow[]>`
      SELECT * FROM w9_answer_images WHERE answer_id = ${BigInt(answerId)} ORDER BY id ASC`;
    return rows.map(toAnswerImage);
  }

  async findAnswerImage(id: number): Promise<W9AnswerImageRecord | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<AnswerImageRow[]>`
      SELECT * FROM w9_answer_images WHERE id = ${BigInt(id)}`;
    return rows[0] ? toAnswerImage(rows[0]) : null;
  }

  async deleteAnswerImage(id: number): Promise<boolean> {
    await this.ensureTables();
    const count = await this.prisma.db.$executeRaw`
      DELETE FROM w9_answer_images WHERE id = ${BigInt(id)}`;
    return count > 0;
  }

  // ---- UAS7 ----

  async findActiveRecordForPatient(patientId: number): Promise<{ medical_record_id: number; status: string } | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<{ medical_record_id: bigint; status: string }[]>`
      SELECT medical_record_id, status FROM w6_medical_records
      WHERE patient_id = ${BigInt(patientId)} AND status = 'in_progress'
      ORDER BY medical_record_id DESC LIMIT 1`;
    return rows[0] ? { medical_record_id: Number(rows[0].medical_record_id), status: rows[0].status } : null;
  }

  async uas7DateExists(patientId: number, scoreDate: string): Promise<boolean> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<{ id: bigint }[]>`
      SELECT id FROM w9_uas7_scores WHERE patient_id = ${BigInt(patientId)} AND score_date = ${scoreDate}`;
    return rows.length > 0;
  }

  async createUas7(input: {
    patientId: number;
    medicalRecordId: number;
    scoreDate: string;
    iss7: number;
    hss7: number;
    note: string | null;
  }): Promise<W9Uas7Record> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<Uas7Row[]>`
      INSERT INTO w9_uas7_scores (patient_id, medical_record_id, score_date, iss7, hss7, note)
      VALUES (${BigInt(input.patientId)}, ${BigInt(input.medicalRecordId)}, ${input.scoreDate}, ${input.iss7}, ${input.hss7}, ${input.note})
      RETURNING *`;
    return toUas7(rows[0]!);
  }

  async listUas7ByPatient(patientId: number): Promise<W9Uas7Record[]> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<Uas7Row[]>`
      SELECT * FROM w9_uas7_scores WHERE patient_id = ${BigInt(patientId)} ORDER BY score_date DESC, id DESC`;
    return rows.map(toUas7);
  }

  async listUas7InRange(patientId: number, startDate: string, endDate: string): Promise<W9Uas7Record[]> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<Uas7Row[]>`
      SELECT * FROM w9_uas7_scores
      WHERE patient_id = ${BigInt(patientId)}
        AND score_date >= ${startDate}
        AND score_date <= ${endDate}
      ORDER BY score_date ASC`;
    return rows.map(toUas7);
  }

  // ---- Shared Lookups ----

  async findUser(userId: number): Promise<{ user_id: number; role_name: string } | null> {
    const rows = await this.prisma.db.$queryRaw<{ ma_nguoi: bigint; ten_vai_tro: string }[]>`
      SELECT n.ma_nguoi, v.ten_vai_tro
      FROM taikhoan t
      JOIN nguoi n ON n.ma_nguoi = t.ma_nguoi
      JOIN vaitro v ON v.ma_vai_tro = t.ma_vai_tro
      WHERE n.ma_nguoi = ${BigInt(userId)}
        AND NOT EXISTS (SELECT 1 FROM deleted_users d WHERE d.ma_nguoi = n.ma_nguoi)`;
    return rows[0] ? { user_id: Number(rows[0].ma_nguoi), role_name: rows[0].ten_vai_tro } : null;
  }

  async findRecord(recordId: number): Promise<{ medical_record_id: number; patient_id: number; status: string } | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<{ medical_record_id: bigint; patient_id: bigint; status: string }[]>`
      SELECT medical_record_id, patient_id, status FROM w6_medical_records WHERE medical_record_id = ${BigInt(recordId)}`;
    if (rows[0]) {
      return {
        medical_record_id: Number(rows[0].medical_record_id),
        patient_id: Number(rows[0].patient_id),
        status: rows[0].status,
      };
    }
    const realRows = await this.prisma.db.$queryRaw<{ ma_ho_so: bigint; ma_benh_nhan: bigint; trang_thai: string }[]>`
      SELECT ma_ho_so, ma_benh_nhan, trang_thai FROM hosobenhan WHERE ma_ho_so = ${BigInt(recordId)} LIMIT 1`;
    return realRows[0]
      ? {
          medical_record_id: Number(realRows[0].ma_ho_so),
          patient_id: Number(realRows[0].ma_benh_nhan),
          status: realRows[0].trang_thai,
        }
      : null;
  }

  async findQuestion(questionId: string): Promise<boolean> {
    const exists = await this.prisma.db.$queryRaw<{ t: string | null }[]>`
      SELECT to_regclass('w4_template_questions')::text AS t`;
    if (!exists[0]?.t) return false;
    const rows = await this.prisma.db.$queryRaw<{ question_id: string }[]>`
      SELECT question_id FROM w4_template_questions WHERE question_id = ${questionId}`;
    return rows.length > 0;
  }

  async findEpisode(episodeId: number): Promise<{
    episode_id: number;
    medical_record_id: number;
    patient_id: number;
    status: string;
  } | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<
      { episode_id: bigint; medical_record_id: bigint; patient_id: bigint; status: string }[]
    >`
      SELECT e.episode_id, e.medical_record_id, e.patient_id,
        COALESCE(r.status, h.trang_thai) AS status
      FROM w8_lesion_episodes e
      LEFT JOIN w6_medical_records r ON r.medical_record_id = e.medical_record_id
      LEFT JOIN hosobenhan h ON h.ma_ho_so = e.medical_record_id
      WHERE e.episode_id = ${BigInt(episodeId)}
        AND (r.medical_record_id IS NOT NULL OR h.ma_ho_so IS NOT NULL)`;
    return rows[0]
      ? {
          episode_id: Number(rows[0].episode_id),
          medical_record_id: Number(rows[0].medical_record_id),
          patient_id: Number(rows[0].patient_id),
          status: rows[0].status,
        }
      : null;
  }

  async findLocation(locationId: number): Promise<{
    lesion_location_id: number;
    episode_id: number;
    patient_id: number;
    status: string;
  } | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<
      { lesion_location_id: bigint; episode_id: bigint; patient_id: bigint; status: string }[]
    >`
      SELECT l.lesion_location_id, l.episode_id, e.patient_id,
        COALESCE(r.status, h.trang_thai) AS status
      FROM w8_lesion_locations l
      JOIN w8_lesion_episodes e ON e.episode_id = l.episode_id
      LEFT JOIN w6_medical_records r ON r.medical_record_id = e.medical_record_id
      LEFT JOIN hosobenhan h ON h.ma_ho_so = e.medical_record_id
      WHERE l.lesion_location_id = ${BigInt(locationId)}
        AND (r.medical_record_id IS NOT NULL OR h.ma_ho_so IS NOT NULL)`;
    return rows[0]
      ? {
          lesion_location_id: Number(rows[0].lesion_location_id),
          episode_id: Number(rows[0].episode_id),
          patient_id: Number(rows[0].patient_id),
          status: rows[0].status,
        }
      : null;
  }
}
