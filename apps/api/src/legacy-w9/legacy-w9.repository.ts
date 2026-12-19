import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import { Injectable } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import { LegacyW8Repository } from '../legacy-w8/legacy-w8.repository.js';
import { toDbId } from '../prisma/db-id.js';
import { PrismaService } from '../prisma/prisma.service.js';

const UPLOADS_DIR = resolve(process.cwd(), 'uploads');
const ANSWER_IMAGE_PURPOSE = 'ANSWER_IMAGE';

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
  pain_score: number | null;
  burn_score: number | null;
  hives_count: number | null;
  local_auas: number | null;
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
  daily_score: string;
  note: string | null;
  created_at: string;
  updated_at: string;
}

interface AttachmentRow {
  attachment_id: bigint;
  user_id: bigint;
  medical_record_id: bigint | null;
  category: string | null;
  description: string | null;
  file_name: string;
  storage_path: string;
  file_type: string | null;
  media_type: string | null;
  file_size: bigint | null;
  file_url: string | null;
  created_at: Date;
  updated_at: Date;
}

interface PhotoRow {
  photo_id: bigint;
  episode_id: bigint | null;
  lesion_location_id: bigint | null;
  attachment_id: bigint;
  file_url: string;
  milestone: string | null;
  itch_score: number | null;
  pain_score: number | null;
  burn_score: number | null;
  hives_count: number | null;
  local_auas: string | null;
  taken_at: Date;
  created_at: Date;
  updated_at: Date;
}

interface AnswerImageRow {
  id: bigint;
  mo_ta_tep: string | null;
  file_url: string | null;
  created_at: Date;
}

interface Uas7Row {
  id: bigint;
  patient_id: bigint;
  medical_record_id: bigint | null;
  score_date: string;
  iss7: number;
  hss7: number;
  created_at: Date;
  updated_at: Date;
}

function parseTimestamp(raw: string | null): Date {
  if (!raw) return new Date();
  const dt = new Date(raw);
  return Number.isNaN(dt.getTime()) ? new Date() : dt;
}

function parseAnswerMeta(raw: string | null): { answer_id: string; attachment_id: string } | null {
  if (!raw || !raw.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const answerId = typeof parsed.answer_id === 'string' ? parsed.answer_id : '';
    const attachmentId = typeof parsed.attachment_id === 'string' ? parsed.attachment_id : '';
    if (!answerId || !attachmentId) return null;
    return { answer_id: answerId, attachment_id: attachmentId };
  } catch {
    return null;
  }
}

function safeExt(fileName: string, fileType: string): string {
  const fromName = extname(fileName);
  if (/^\.[a-zA-Z0-9]{1,8}$/.test(fromName)) return fromName.toLowerCase();
  if (fileType === 'image/png') return '.png';
  if (fileType === 'image/webp') return '.webp';
  return '.jpg';
}

function toLocalFilePath(storagePath: string): string | null {
  if (!storagePath.startsWith('uploads/')) return null;
  const fileName = basename(storagePath);
  return fileName ? resolve(UPLOADS_DIR, fileName) : null;
}

async function readStoredBytes(storagePath: string, fileUrl: string | null): Promise<Buffer> {
  const localPath = toLocalFilePath(storagePath);
  if (localPath && existsSync(localPath)) {
    return readFileSync(localPath);
  }
  if (fileUrl && (fileUrl.startsWith('http://') || fileUrl.startsWith('https://'))) {
    try {
      const response = await fetch(fileUrl);
      if (response.ok) {
        return Buffer.from(await response.arrayBuffer());
      }
    } catch {
      return Buffer.alloc(0);
    }
  }
  return Buffer.alloc(0);
}

function toAttachment(r: AttachmentRow): W9AttachmentRecord {
  const id = String(r.attachment_id);
  const url = r.file_url ?? `/api/v1/image-attachments/view/${id}`;
  return {
    id,
    attachment_id: id,
    user_id: String(r.user_id),
    medical_record_id: r.medical_record_id === null ? null : String(r.medical_record_id),
    question_id: null,
    category: r.category,
    description: r.description,
    file_name: r.file_name,
    file_type: r.file_type ?? 'image/jpeg',
    media_type: r.media_type ?? 'image',
    file_size: Number(r.file_size ?? 0),
    file_url: url,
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
    episode_id: String(r.episode_id ?? 0),
    location_id: loc,
    lesion_location_id: loc,
    attachment_id: String(r.attachment_id),
    file_url: r.file_url,
    attachment: {
      attachment_id: String(r.attachment_id),
      file_url: r.file_url,
    },
    milestone: r.milestone ?? 'start',
    itch_score: r.itch_score,
    pain_score: r.pain_score,
    burn_score: r.burn_score,
    hives_count: r.hives_count,
    local_auas: r.local_auas === null ? null : Number(r.local_auas),
    annotated_url: null,
    taken_at: r.taken_at.toISOString(),
    created_at: r.created_at.toISOString(),
    updated_at: r.updated_at.toISOString(),
  } as W9PhotoRecord;
}

function toAnswerImage(r: AnswerImageRow): W9AnswerImageRecord {
  const id = String(r.id);
  const meta = parseAnswerMeta(r.mo_ta_tep);
  return {
    id,
    answer_image_id: id,
    answer_id: meta?.answer_id ?? '0',
    attachment_id: meta?.attachment_id ?? id,
    file_url: r.file_url ?? `/api/v1/image-attachments/view/${meta?.attachment_id ?? id}`,
    created_at: r.created_at.toISOString(),
  };
}

function toUas7(r: Uas7Row): W9Uas7Record {
  const id = String(r.id);
  const total = String(r.iss7 + r.hss7);
  return {
    id,
    uas7_id: id,
    patient_id: String(r.patient_id),
    medical_record_id: String(r.medical_record_id ?? 0),
    score_date: r.score_date,
    iss7: String(r.iss7),
    hss7: String(r.hss7),
    total_score: total,
    daily_score: total,
    note: null,
    created_at: r.created_at.toISOString(),
    updated_at: r.updated_at.toISOString(),
  };
}

interface AttachmentMeta {
  medical_record_id?: string | null;
  question_id?: string | null;
}

@Injectable()
export class LegacyW9Repository {
  private readonly attachmentMeta = new Map<number, AttachmentMeta>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly lesions: LegacyW8Repository,
  ) {}

  private applyAttachmentMeta(row: AttachmentRow): W9AttachmentRecord {
    const base = toAttachment(row);
    const meta = this.attachmentMeta.get(Number(row.attachment_id));
    if (!meta) return base;
    return {
      ...base,
      medical_record_id:
        meta.medical_record_id !== undefined ? meta.medical_record_id : base.medical_record_id,
      question_id: meta.question_id !== undefined ? meta.question_id : base.question_id,
    };
  }

  // ---- Attachments (tepdinhkem + uploads/) ----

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
    const userId = toDbId(input.userId);
    const accRows = await this.prisma.db.$queryRaw<{ ma_tai_khoan: bigint }[]>`
      SELECT ma_tai_khoan
      FROM taikhoan
      WHERE ma_nguoi = ${userId}
      ORDER BY trang_thai_hoat_dong DESC, ma_tai_khoan ASC
      LIMIT 1`;
    const accountId = accRows[0]?.ma_tai_khoan ?? null;

    let resolvedRecordId: bigint | null =
      input.medicalRecordId === null ? null : toDbId(input.medicalRecordId);
    if (resolvedRecordId === null) {
      const recRows = await this.prisma.db.$queryRaw<{ ma_ho_so: bigint }[]>`
        SELECT ma_ho_so
        FROM hosobenhan
        WHERE ma_benh_nhan = ${userId}
        ORDER BY ma_ho_so DESC
        LIMIT 1`;
      resolvedRecordId = recRows[0]?.ma_ho_so ?? null;
    }
    if (resolvedRecordId === null) {
      const anyRec = await this.prisma.db.$queryRaw<{ ma_ho_so: bigint }[]>`
        SELECT ma_ho_so FROM hosobenhan ORDER BY ma_ho_so ASC LIMIT 1`;
      resolvedRecordId = anyRec[0]?.ma_ho_so ?? null;
    }
    if (resolvedRecordId === null) {
      await this.prisma.db.$transaction(async (tx) => {
        await tx.$executeRaw`
          INSERT INTO benhnhan (ma_benh_nhan) VALUES (${userId}) ON CONFLICT (ma_benh_nhan) DO NOTHING`;
        const draftRows = await tx.$queryRaw<{ ma_ho_so: bigint }[]>`
          INSERT INTO hosobenhan (ma_benh_nhan, loai_benh_an, trang_thai, thoi_diem_kham_lan_dau)
          VALUES (${userId}, 'CAP', 'draft', CURRENT_TIMESTAMP)
          RETURNING ma_ho_so`;
        resolvedRecordId = draftRows[0]!.ma_ho_so;
        await tx.$executeRaw`
          INSERT INTO benhanmaydaycap (ma_ho_so) VALUES (${resolvedRecordId}) ON CONFLICT DO NOTHING`;
      });
    }

    mkdirSync(UPLOADS_DIR, { recursive: true });
    const storedName = `${randomUUID()}${safeExt(input.fileName, input.fileType)}`;
    const storagePath = `uploads/${storedName}`;
    writeFileSync(resolve(UPLOADS_DIR, storedName), input.fileData);

    const safeFileName = input.fileName.trim() || 'upload.jpg';
    const byteSize = Math.max(1, input.fileSize || input.fileData.length);
    const purpose = input.category?.trim() || null;

    try {
      const rows = await this.prisma.db.$queryRaw<AttachmentRow[]>`
        INSERT INTO tepdinhkem (
          ma_ho_so,
          ma_tai_khoan,
          ten_tep_goc,
          duong_dan_luu_tru,
          duong_dan_url,
          dinh_dang_tep,
          loai_phuong_tien,
          dung_luong_byte,
          phan_loai_muc_dich,
          mo_ta_tep
        ) VALUES (
          ${resolvedRecordId},
          ${accountId},
          ${safeFileName.slice(0, 255)},
          ${storagePath},
          '',
          ${input.fileType.slice(0, 50)},
          'image',
          ${BigInt(byteSize)},
          ${purpose},
          ${input.description}
        )
        RETURNING
          ma_tep_dinh_kem AS attachment_id,
          ${userId}::bigint AS user_id,
          ma_ho_so AS medical_record_id,
          phan_loai_muc_dich AS category,
          mo_ta_tep AS description,
          ten_tep_goc AS file_name,
          duong_dan_luu_tru AS storage_path,
          dinh_dang_tep AS file_type,
          loai_phuong_tien AS media_type,
          dung_luong_byte AS file_size,
          duong_dan_url AS file_url,
          thoi_diem_tao AS created_at,
          thoi_diem_cap_nhat AS updated_at`;
      const row = rows[0]!;
      const url = `/api/v1/image-attachments/view/${row.attachment_id}`;
      const updated = await this.prisma.db.$queryRaw<AttachmentRow[]>`
        UPDATE tepdinhkem
        SET duong_dan_url = ${url}
        WHERE ma_tep_dinh_kem = ${row.attachment_id}
        RETURNING
          ma_tep_dinh_kem AS attachment_id,
          ${userId}::bigint AS user_id,
          ma_ho_so AS medical_record_id,
          phan_loai_muc_dich AS category,
          mo_ta_tep AS description,
          ten_tep_goc AS file_name,
          duong_dan_luu_tru AS storage_path,
          dinh_dang_tep AS file_type,
          loai_phuong_tien AS media_type,
          dung_luong_byte AS file_size,
          duong_dan_url AS file_url,
          thoi_diem_tao AS created_at,
          thoi_diem_cap_nhat AS updated_at`;
      const finalRow = updated[0]!;
      this.attachmentMeta.set(Number(finalRow.attachment_id), {
        medical_record_id: input.medicalRecordId === null ? null : String(input.medicalRecordId),
        question_id: input.questionId,
      });
      return this.applyAttachmentMeta(finalRow);
    } catch (err) {
      const localPath = toLocalFilePath(storagePath);
      if (localPath && existsSync(localPath)) {
        try {
          unlinkSync(localPath);
        } catch {
          // ignore cleanup failure
        }
      }
      throw err;
    }
  }

  async findAttachment(id: number): Promise<(W9AttachmentRecord & { file_data: Buffer }) | null> {
    const rows = await this.prisma.db.$queryRaw<AttachmentRow[]>`
      SELECT
        t.ma_tep_dinh_kem AS attachment_id,
        COALESCE(a.ma_nguoi, h.ma_benh_nhan, 0) AS user_id,
        t.ma_ho_so AS medical_record_id,
        t.phan_loai_muc_dich AS category,
        t.mo_ta_tep AS description,
        t.ten_tep_goc AS file_name,
        t.duong_dan_luu_tru AS storage_path,
        t.dinh_dang_tep AS file_type,
        t.loai_phuong_tien AS media_type,
        t.dung_luong_byte AS file_size,
        t.duong_dan_url AS file_url,
        t.thoi_diem_tao AS created_at,
        t.thoi_diem_cap_nhat AS updated_at
      FROM tepdinhkem t
      LEFT JOIN taikhoan a ON a.ma_tai_khoan = t.ma_tai_khoan
      LEFT JOIN hosobenhan h ON h.ma_ho_so = t.ma_ho_so
      WHERE t.ma_tep_dinh_kem = ${toDbId(id)}
        AND COALESCE(t.phan_loai_muc_dich, '') <> ${ANSWER_IMAGE_PURPOSE}
      LIMIT 1`;
    const row = rows[0];
    if (!row) return null;
    const fileData = await readStoredBytes(row.storage_path, row.file_url);
    return { ...this.applyAttachmentMeta(row), file_data: fileData };
  }

  async listAttachmentsByUser(userId: number): Promise<W9AttachmentRecord[]> {
    const uId = toDbId(userId);
    const rows = await this.prisma.db.$queryRaw<AttachmentRow[]>`
      SELECT
        t.ma_tep_dinh_kem AS attachment_id,
        COALESCE(a.ma_nguoi, h.ma_benh_nhan, ${uId}) AS user_id,
        t.ma_ho_so AS medical_record_id,
        t.phan_loai_muc_dich AS category,
        t.mo_ta_tep AS description,
        t.ten_tep_goc AS file_name,
        t.duong_dan_luu_tru AS storage_path,
        t.dinh_dang_tep AS file_type,
        t.loai_phuong_tien AS media_type,
        t.dung_luong_byte AS file_size,
        t.duong_dan_url AS file_url,
        t.thoi_diem_tao AS created_at,
        t.thoi_diem_cap_nhat AS updated_at
      FROM tepdinhkem t
      LEFT JOIN taikhoan a ON a.ma_tai_khoan = t.ma_tai_khoan
      LEFT JOIN hosobenhan h ON h.ma_ho_so = t.ma_ho_so
      WHERE COALESCE(t.phan_loai_muc_dich, '') <> ${ANSWER_IMAGE_PURPOSE}
        AND (a.ma_nguoi = ${uId} OR (t.ma_tai_khoan IS NULL AND h.ma_benh_nhan = ${uId}))
      ORDER BY t.ma_tep_dinh_kem DESC`;
    return rows.map((r) => this.applyAttachmentMeta(r));
  }

  async isAttachmentReferenced(id: number): Promise<boolean> {
    const targetId = toDbId(id);
    const [p, a] = await Promise.all([
      this.prisma.db.$queryRaw<{ ma_anh: bigint }[]>`
        SELECT a.ma_anh
        FROM anhchuptonthuong a
        LEFT JOIN dottonthuongda d ON d.ma_dot_ton_thuong_da = a.ma_dot_ton_thuong_da
        LEFT JOIN hosobenhan h ON h.ma_ho_so = d.ma_ho_so_man
        WHERE a.ma_tep_dinh_kem = ${targetId}
          AND COALESCE(h.ly_do_huy, '') <> 'DELETED'
        LIMIT 1`,
      this.prisma.db.$queryRaw<{ ma_tep_dinh_kem: bigint }[]>`
        SELECT t.ma_tep_dinh_kem
        FROM tepdinhkem t
        LEFT JOIN hosobenhan h ON h.ma_ho_so = t.ma_ho_so
        WHERE t.phan_loai_muc_dich = ${ANSWER_IMAGE_PURPOSE}
          AND t.mo_ta_tep ~ '^\\{'
          AND (t.mo_ta_tep::jsonb->>'attachment_id') = ${String(id)}
          AND COALESCE(h.ly_do_huy, '') <> 'DELETED'
        LIMIT 1`,
    ]);
    return p.length > 0 || a.length > 0;
  }

  async deleteAttachment(id: number): Promise<boolean> {
    const rows = await this.prisma.db.$queryRaw<{ storage_path: string }[]>`
      DELETE FROM tepdinhkem
      WHERE ma_tep_dinh_kem = ${toDbId(id)}
        AND COALESCE(phan_loai_muc_dich, '') <> ${ANSWER_IMAGE_PURPOSE}
      RETURNING duong_dan_luu_tru AS storage_path`;
    const deleted = rows[0];
    if (!deleted) return false;

    const localPath = toLocalFilePath(deleted.storage_path);
    if (localPath && existsSync(localPath)) {
      const stillUsed = await this.prisma.db.$queryRaw<{ c: bigint }[]>`
        SELECT COUNT(*)::bigint AS c FROM tepdinhkem WHERE duong_dan_luu_tru = ${deleted.storage_path}`;
      if (Number(stillUsed[0]?.c ?? 0) === 0) {
        try {
          unlinkSync(localPath);
        } catch {
          // ignore cleanup failure
        }
      }
    }
    return true;
  }

  // ---- Photos (anhchuptonthuong) ----

  async createPhoto(input: {
    episodeId: number;
    locationId: number | null;
    attachmentId: number;
    fileUrl: string;
    milestone: string;
    itchScore: number | null;
    painScore: number | null;
    burnScore: number | null;
    hivesCount: number | null;
    localAuas: number | null;
    annotatedUrl: string | null;
    takenAt: string | null;
  }): Promise<W9PhotoRecord> {
    const takenAt = parseTimestamp(input.takenAt);
    const rows = await this.prisma.db.$queryRaw<PhotoRow[]>`
      INSERT INTO anhchuptonthuong (
        ma_tep_dinh_kem,
        ma_dot_ton_thuong_da,
        ma_vi_tri_ton_thuong,
        thoi_diem_chup,
        moc_tien_trien,
        diem_ngua_nrs,
        diem_dau_nrs,
        diem_bong_rat_nrs,
        so_luong_not_san,
        chi_so_auas_cuc_bo,
        url_anh
      ) VALUES (
        ${toDbId(input.attachmentId)},
        ${toDbId(input.episodeId)},
        ${input.locationId === null ? null : toDbId(input.locationId)},
        ${takenAt},
        ${input.milestone},
        ${input.itchScore},
        ${input.painScore},
        ${input.burnScore},
        ${input.hivesCount},
        ${input.localAuas},
        ${input.fileUrl}
      )
      RETURNING
        ma_anh AS photo_id,
        ma_dot_ton_thuong_da AS episode_id,
        ma_vi_tri_ton_thuong AS lesion_location_id,
        ma_tep_dinh_kem AS attachment_id,
        COALESCE(url_anh, '/api/v1/image-attachments/view/' || ma_tep_dinh_kem::text) AS file_url,
        moc_tien_trien AS milestone,
        diem_ngua_nrs AS itch_score,
        diem_dau_nrs AS pain_score,
        diem_bong_rat_nrs AS burn_score,
        so_luong_not_san AS hives_count,
        chi_so_auas_cuc_bo::text AS local_auas,
        thoi_diem_chup AS taken_at,
        thoi_diem_tao AS created_at,
        thoi_diem_cap_nhat AS updated_at`;
    return toPhoto(rows[0]!);
  }

  async findPhoto(id: number): Promise<W9PhotoRecord | null> {
    const rows = await this.prisma.db.$queryRaw<PhotoRow[]>`
      SELECT
        a.ma_anh AS photo_id,
        a.ma_dot_ton_thuong_da AS episode_id,
        a.ma_vi_tri_ton_thuong AS lesion_location_id,
        a.ma_tep_dinh_kem AS attachment_id,
        COALESCE(a.url_anh, t.duong_dan_url, '/api/v1/image-attachments/view/' || a.ma_tep_dinh_kem::text) AS file_url,
        a.moc_tien_trien AS milestone,
        a.diem_ngua_nrs AS itch_score,
        a.diem_dau_nrs AS pain_score,
        a.diem_bong_rat_nrs AS burn_score,
        a.so_luong_not_san AS hives_count,
        a.chi_so_auas_cuc_bo::text AS local_auas,
        a.thoi_diem_chup AS taken_at,
        a.thoi_diem_tao AS created_at,
        a.thoi_diem_cap_nhat AS updated_at
      FROM anhchuptonthuong a
      JOIN tepdinhkem t ON t.ma_tep_dinh_kem = a.ma_tep_dinh_kem
      WHERE a.ma_anh = ${toDbId(id)}`;
    return rows[0] ? toPhoto(rows[0]) : null;
  }

  async listPhotosByLocation(locationId: number): Promise<W9PhotoRecord[]> {
    const rows = await this.prisma.db.$queryRaw<PhotoRow[]>`
      SELECT
        a.ma_anh AS photo_id,
        a.ma_dot_ton_thuong_da AS episode_id,
        a.ma_vi_tri_ton_thuong AS lesion_location_id,
        a.ma_tep_dinh_kem AS attachment_id,
        COALESCE(a.url_anh, t.duong_dan_url, '/api/v1/image-attachments/view/' || a.ma_tep_dinh_kem::text) AS file_url,
        a.moc_tien_trien AS milestone,
        a.diem_ngua_nrs AS itch_score,
        a.diem_dau_nrs AS pain_score,
        a.diem_bong_rat_nrs AS burn_score,
        a.so_luong_not_san AS hives_count,
        a.chi_so_auas_cuc_bo::text AS local_auas,
        a.thoi_diem_chup AS taken_at,
        a.thoi_diem_tao AS created_at,
        a.thoi_diem_cap_nhat AS updated_at
      FROM anhchuptonthuong a
      JOIN tepdinhkem t ON t.ma_tep_dinh_kem = a.ma_tep_dinh_kem
      WHERE a.ma_vi_tri_ton_thuong = ${toDbId(locationId)}
      ORDER BY a.ma_anh ASC`;
    return rows.map(toPhoto);
  }

  async updatePhotoMilestone(
    id: number,
    changes: Partial<{
      milestone: string;
      itch_score: number | null;
      pain_score: number | null;
      burn_score: number | null;
      hives_count: number | null;
      local_auas: number | null;
      annotated_url: string | null;
      taken_at: string | null;
    }>,
  ): Promise<W9PhotoRecord | null> {
    const cur = await this.findPhoto(id);
    if (!cur) return null;
    const takenAt = parseTimestamp(changes.taken_at !== undefined ? changes.taken_at : cur.taken_at);
    await this.prisma.db.$executeRaw`
      UPDATE anhchuptonthuong
      SET moc_tien_trien = ${changes.milestone !== undefined ? changes.milestone : cur.milestone},
          diem_ngua_nrs = ${changes.itch_score !== undefined ? changes.itch_score : cur.itch_score},
          diem_dau_nrs = ${changes.pain_score !== undefined ? changes.pain_score : cur.pain_score},
          diem_bong_rat_nrs = ${changes.burn_score !== undefined ? changes.burn_score : cur.burn_score},
          so_luong_not_san = ${changes.hives_count !== undefined ? changes.hives_count : cur.hives_count},
          chi_so_auas_cuc_bo = ${changes.local_auas !== undefined ? changes.local_auas : cur.local_auas},
          thoi_diem_chup = ${takenAt},
          thoi_diem_cap_nhat = CURRENT_TIMESTAMP
      WHERE ma_anh = ${toDbId(id)}`;
    return this.findPhoto(id);
  }

  async deletePhoto(id: number): Promise<boolean> {
    const count = await this.prisma.db.$executeRaw`
      DELETE FROM anhchuptonthuong WHERE ma_anh = ${toDbId(id)}`;
    return count > 0;
  }

  // ---- Answer Images (stored as tepdinhkem links) ----

  async findAnswerWithRecord(answerId: number): Promise<{
    answer_id: number;
    medical_record_id: number;
    patient_id: number;
    status: string;
  } | null> {
    const rows = await this.prisma.db.$queryRaw<
      { id: bigint; medical_record_id: bigint; patient_id: bigint; status: string }[]
    >`
      SELECT
        c.ma_cau_tra_loi AS id,
        COALESCE(p.ma_ho_so, 0) AS medical_record_id,
        COALESCE(p.ma_benh_nhan, h.ma_benh_nhan, 0) AS patient_id,
        COALESCE(h.trang_thai, 'pending') AS status
      FROM cautraloi c
      JOIN phieutraloi p ON p.ma_phieu = c.ma_phieu
      LEFT JOIN hosobenhan h ON h.ma_ho_so = p.ma_ho_so
      WHERE c.ma_cau_tra_loi = ${toDbId(answerId)}
        AND COALESCE(h.ly_do_huy, '') <> 'DELETED'
      LIMIT 1`;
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
    const rows = await this.prisma.db.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*)::bigint AS count
      FROM tepdinhkem
      WHERE phan_loai_muc_dich = ${ANSWER_IMAGE_PURPOSE}
        AND mo_ta_tep ~ '^\\{'
        AND (mo_ta_tep::jsonb->>'answer_id') = ${String(answerId)}`;
    return Number(rows[0]?.count ?? 0);
  }

  async answerImageExists(answerId: number, attachmentId: number): Promise<boolean> {
    const rows = await this.prisma.db.$queryRaw<{ id: bigint }[]>`
      SELECT ma_tep_dinh_kem AS id
      FROM tepdinhkem
      WHERE phan_loai_muc_dich = ${ANSWER_IMAGE_PURPOSE}
        AND mo_ta_tep ~ '^\\{'
        AND (mo_ta_tep::jsonb->>'answer_id') = ${String(answerId)}
        AND (mo_ta_tep::jsonb->>'attachment_id') = ${String(attachmentId)}
      LIMIT 1`;
    return rows.length > 0;
  }

  async createAnswerImage(
    answerId: number,
    attachmentId: number,
    fileUrl: string,
  ): Promise<W9AnswerImageRecord> {
    const srcRows = await this.prisma.db.$queryRaw<
      {
        ma_ho_so: bigint;
        ma_tai_khoan: bigint | null;
        ten_tep_goc: string;
        duong_dan_luu_tru: string;
        dinh_dang_tep: string | null;
        loai_phuong_tien: string | null;
        dung_luong_byte: bigint | null;
      }[]
    >`
      SELECT
        t.ma_ho_so,
        t.ma_tai_khoan,
        t.ten_tep_goc,
        t.duong_dan_luu_tru,
        t.dinh_dang_tep,
        t.loai_phuong_tien,
        t.dung_luong_byte
      FROM tepdinhkem t
      WHERE t.ma_tep_dinh_kem = ${toDbId(attachmentId)}
      LIMIT 1`;
    const src = srcRows[0];
    if (!src) throw new AppException('4001');

    const ansRecRows = await this.prisma.db.$queryRaw<{ ma_ho_so: bigint | null }[]>`
      SELECT p.ma_ho_so
      FROM cautraloi c
      JOIN phieutraloi p ON p.ma_phieu = c.ma_phieu
      WHERE c.ma_cau_tra_loi = ${toDbId(answerId)}
      LIMIT 1`;
    const recordId = ansRecRows[0]?.ma_ho_so ?? src.ma_ho_so;
    const meta = JSON.stringify({
      answer_id: String(answerId),
      attachment_id: String(attachmentId),
    });

    const rows = await this.prisma.db.$queryRaw<AnswerImageRow[]>`
      INSERT INTO tepdinhkem (
        ma_ho_so,
        ma_tai_khoan,
        ten_tep_goc,
        duong_dan_luu_tru,
        duong_dan_url,
        dinh_dang_tep,
        loai_phuong_tien,
        dung_luong_byte,
        phan_loai_muc_dich,
        mo_ta_tep
      ) VALUES (
        ${recordId},
        ${src.ma_tai_khoan},
        ${src.ten_tep_goc},
        ${src.duong_dan_luu_tru},
        ${fileUrl},
        ${src.dinh_dang_tep},
        ${src.loai_phuong_tien},
        ${src.dung_luong_byte},
        ${ANSWER_IMAGE_PURPOSE},
        ${meta}
      )
      RETURNING
        ma_tep_dinh_kem AS id,
        mo_ta_tep,
        duong_dan_url AS file_url,
        thoi_diem_tao AS created_at`;
    return toAnswerImage(rows[0]!);
  }

  async listAnswerImages(answerId: number): Promise<W9AnswerImageRecord[]> {
    const rows = await this.prisma.db.$queryRaw<AnswerImageRow[]>`
      SELECT
        ma_tep_dinh_kem AS id,
        mo_ta_tep,
        duong_dan_url AS file_url,
        thoi_diem_tao AS created_at
      FROM tepdinhkem
      WHERE phan_loai_muc_dich = ${ANSWER_IMAGE_PURPOSE}
        AND mo_ta_tep ~ '^\\{'
        AND (mo_ta_tep::jsonb->>'answer_id') = ${String(answerId)}
      ORDER BY ma_tep_dinh_kem ASC`;
    return rows.map(toAnswerImage);
  }

  async findAnswerImage(id: number): Promise<W9AnswerImageRecord | null> {
    const rows = await this.prisma.db.$queryRaw<AnswerImageRow[]>`
      SELECT
        ma_tep_dinh_kem AS id,
        mo_ta_tep,
        duong_dan_url AS file_url,
        thoi_diem_tao AS created_at
      FROM tepdinhkem
      WHERE ma_tep_dinh_kem = ${toDbId(id)}
        AND phan_loai_muc_dich = ${ANSWER_IMAGE_PURPOSE}
      LIMIT 1`;
    return rows[0] ? toAnswerImage(rows[0]) : null;
  }

  async deleteAnswerImage(id: number): Promise<boolean> {
    const count = await this.prisma.db.$executeRaw`
      DELETE FROM tepdinhkem
      WHERE ma_tep_dinh_kem = ${toDbId(id)}
        AND phan_loai_muc_dich = ${ANSWER_IMAGE_PURPOSE}`;
    return count > 0;
  }

  // ---- UAS7 (nhatkyuashangngay) ----

  async findActiveRecordForPatient(
    patientId: number,
    _clinicalOnly = false,
  ): Promise<{ medical_record_id: number; status: string } | null> {
    const rows = await this.prisma.db.$queryRaw<{ medical_record_id: bigint; status: string }[]>`
      SELECT ma_ho_so AS medical_record_id, trang_thai AS status
      FROM hosobenhan
      WHERE ma_benh_nhan = ${toDbId(patientId)}
        AND trang_thai = 'in_progress'
        AND loai_benh_an IN ('CAP', 'MAN')
        AND COALESCE(ly_do_huy, '') <> 'DELETED'
      ORDER BY ma_ho_so DESC
      LIMIT 1`;
    return rows[0]
      ? { medical_record_id: Number(rows[0].medical_record_id), status: rows[0].status }
      : null;
  }

  async createUas7(input: {
    patientId: number;
    medicalRecordId: number;
    clinical: boolean;
    scoreDate: string;
    iss7: number;
    hss7: number;
    note: string | null;
  }): Promise<W9Uas7Record | null> {
    const recordId = toDbId(input.medicalRecordId);
    const recRows = await this.prisma.db.$queryRaw<{ loai_benh_an: string }[]>`
      SELECT loai_benh_an FROM hosobenhan WHERE ma_ho_so = ${recordId} LIMIT 1`;
    const maHoSoMan = recRows[0]?.loai_benh_an === 'MAN' ? recordId : null;

    const rows = await this.prisma.db.$queryRaw<Uas7Row[]>`
      INSERT INTO nhatkyuashangngay (
        ma_chu_ky,
        ma_ho_so_man,
        ma_benh_nhan,
        ngay_cham_diem,
        ngay_thu_may_trong_chu_ky,
        diem_san_phu_hss,
        diem_ngua_iss,
        trang_thai_ngay
      ) VALUES (
        NULL,
        ${maHoSoMan},
        ${toDbId(input.patientId)},
        ${input.scoreDate}::date,
        NULL,
        ${input.hss7},
        ${input.iss7},
        'HOP_LE'
      )
      ON CONFLICT (ma_benh_nhan, ngay_cham_diem) DO NOTHING
      RETURNING
        ma_nhat_ky_uas AS id,
        ma_benh_nhan AS patient_id,
        COALESCE(ma_ho_so_man, ${recordId}) AS medical_record_id,
        ngay_cham_diem::text AS score_date,
        diem_ngua_iss AS iss7,
        diem_san_phu_hss AS hss7,
        thoi_diem_cap_nhat AS created_at,
        thoi_diem_cap_nhat AS updated_at`;
    return rows[0] ? toUas7(rows[0]) : null;
  }

  async listUas7ByPatient(patientId: number): Promise<W9Uas7Record[]> {
    const rows = await this.prisma.db.$queryRaw<Uas7Row[]>`
      SELECT
        u.ma_nhat_ky_uas AS id,
        u.ma_benh_nhan AS patient_id,
        COALESCE(
          u.ma_ho_so_man,
          (
            SELECT h.ma_ho_so
            FROM hosobenhan h
            WHERE h.ma_benh_nhan = u.ma_benh_nhan AND h.loai_benh_an IN ('CAP', 'MAN')
            ORDER BY h.ma_ho_so DESC
            LIMIT 1
          )
        ) AS medical_record_id,
        u.ngay_cham_diem::text AS score_date,
        u.diem_ngua_iss AS iss7,
        u.diem_san_phu_hss AS hss7,
        u.thoi_diem_cap_nhat AS created_at,
        u.thoi_diem_cap_nhat AS updated_at
      FROM nhatkyuashangngay u
      WHERE u.ma_benh_nhan = ${toDbId(patientId)}
      ORDER BY u.ngay_cham_diem DESC, u.ma_nhat_ky_uas DESC`;
    return rows.map(toUas7);
  }

  async listUas7InRange(
    patientId: number,
    startDate: string,
    endDate: string,
  ): Promise<W9Uas7Record[]> {
    const rows = await this.prisma.db.$queryRaw<Uas7Row[]>`
      SELECT
        u.ma_nhat_ky_uas AS id,
        u.ma_benh_nhan AS patient_id,
        COALESCE(
          u.ma_ho_so_man,
          (
            SELECT h.ma_ho_so
            FROM hosobenhan h
            WHERE h.ma_benh_nhan = u.ma_benh_nhan AND h.loai_benh_an IN ('CAP', 'MAN')
            ORDER BY h.ma_ho_so DESC
            LIMIT 1
          )
        ) AS medical_record_id,
        u.ngay_cham_diem::text AS score_date,
        u.diem_ngua_iss AS iss7,
        u.diem_san_phu_hss AS hss7,
        u.thoi_diem_cap_nhat AS created_at,
        u.thoi_diem_cap_nhat AS updated_at
      FROM nhatkyuashangngay u
      WHERE u.ma_benh_nhan = ${toDbId(patientId)}
        AND u.ngay_cham_diem >= ${startDate}::date
        AND u.ngay_cham_diem <= ${endDate}::date
      ORDER BY u.ngay_cham_diem ASC`;
    return rows.map(toUas7);
  }

  // ---- Shared Lookups ----

  async findUser(userId: number): Promise<{ user_id: number; role_name: string } | null> {
    const rows = await this.prisma.db.$queryRaw<{ ma_nguoi: bigint; ten_vai_tro: string }[]>`
      SELECT n.ma_nguoi, v.ten_vai_tro
      FROM taikhoan t
      JOIN nguoi n ON n.ma_nguoi = t.ma_nguoi
      JOIN vaitro v ON v.ma_vai_tro = t.ma_vai_tro
      WHERE n.ma_nguoi = ${toDbId(userId)}
        AND t.trang_thai_hoat_dong = TRUE
      ORDER BY t.ma_tai_khoan ASC
      LIMIT 1`;
    return rows[0] ? { user_id: Number(rows[0].ma_nguoi), role_name: rows[0].ten_vai_tro } : null;
  }

  findRecord(recordId: number, clinicalOnly = false) {
    return this.lesions.findRecord(recordId, clinicalOnly);
  }

  async findQuestion(questionId: string): Promise<boolean> {
    const rows = await this.prisma.db.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS(SELECT 1 FROM cauhoi WHERE ma_code = ${questionId}) AS exists`;
    return Boolean(rows[0]?.exists);
  }

  async findEpisode(episodeId: number): Promise<{
    episode_id: number;
    medical_record_id: number;
    patient_id: number;
    status: string;
  } | null> {
    const rows = await this.prisma.db.$queryRaw<
      { episode_id: bigint; medical_record_id: bigint | null; patient_id: bigint; status: string | null }[]
    >`
      SELECT
        d.ma_dot_ton_thuong_da AS episode_id,
        COALESCE(d.ma_ho_so_man, h_fallback.ma_ho_so) AS medical_record_id,
        d.ma_benh_nhan AS patient_id,
        COALESCE(h_man.trang_thai, h_fallback.trang_thai, 'in_progress') AS status
      FROM dottonthuongda d
      LEFT JOIN hosobenhan h_man ON h_man.ma_ho_so = d.ma_ho_so_man
      LEFT JOIN LATERAL (
        SELECT h.ma_ho_so, h.trang_thai
        FROM hosobenhan h
        WHERE h.ma_benh_nhan = d.ma_benh_nhan AND h.loai_benh_an IN ('CAP', 'MAN')
        ORDER BY h.ma_ho_so DESC
        LIMIT 1
      ) h_fallback ON TRUE
      WHERE d.ma_dot_ton_thuong_da = ${toDbId(episodeId)}`;
    return rows[0]
      ? {
          episode_id: Number(rows[0].episode_id),
          medical_record_id: Number(rows[0].medical_record_id ?? 0),
          patient_id: Number(rows[0].patient_id),
          status: rows[0].status ?? 'in_progress',
        }
      : null;
  }

  async findLocation(locationId: number): Promise<{
    lesion_location_id: number;
    episode_id: number;
    patient_id: number;
    status: string;
  } | null> {
    const rows = await this.prisma.db.$queryRaw<
      { lesion_location_id: bigint; episode_id: bigint; patient_id: bigint; status: string | null }[]
    >`
      SELECT
        l.ma_vi_tri_ton_thuong AS lesion_location_id,
        l.ma_dot_ton_thuong_da AS episode_id,
        d.ma_benh_nhan AS patient_id,
        COALESCE(h_man.trang_thai, h_fallback.trang_thai, 'in_progress') AS status
      FROM vitritonthuong l
      JOIN dottonthuongda d ON d.ma_dot_ton_thuong_da = l.ma_dot_ton_thuong_da
      LEFT JOIN hosobenhan h_man ON h_man.ma_ho_so = d.ma_ho_so_man
      LEFT JOIN LATERAL (
        SELECT h.ma_ho_so, h.trang_thai
        FROM hosobenhan h
        WHERE h.ma_benh_nhan = d.ma_benh_nhan AND h.loai_benh_an IN ('CAP', 'MAN')
        ORDER BY h.ma_ho_so DESC
        LIMIT 1
      ) h_fallback ON TRUE
      WHERE l.ma_vi_tri_ton_thuong = ${toDbId(locationId)}`;
    return rows[0]
      ? {
          lesion_location_id: Number(rows[0].lesion_location_id),
          episode_id: Number(rows[0].episode_id),
          patient_id: Number(rows[0].patient_id),
          status: rows[0].status ?? 'in_progress',
        }
      : null;
  }
}
