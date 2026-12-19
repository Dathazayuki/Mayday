import { Injectable } from '@nestjs/common';
import { toDbId } from '../prisma/db-id.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface W8EpisodeRecord {
  episode_id: string;
  medical_record_id: string;
  record_source?: 'clinical';
  record_status?: string;
  patient_id: string;
  name: string;
  occurred_at: string | null;
  context_tags: string | null;
  context_other: string | null;
  medication_name: string | null;
  medication_taken_ago: string | null;
  medication_unit: string | null;
  description: string | null;
  created_at: string;
  updated_at: string;
  locations?: W8LocationRecord[];
}

export interface W8LocationRecord {
  lesion_location_id: string;
  episode_id: string;
  body_part: string;
  occurred_at: string | null;
  context_tags: string | null;
  context_other: string | null;
  medication_name: string | null;
  medication_taken_ago: string | null;
  medication_unit: string | null;
  created_at: string;
  updated_at: string;
  photos?: unknown[];
}

interface EpisodeRow {
  episode_id: bigint;
  medical_record_id: bigint | null;
  patient_id: bigint;
  name: string | null;
  occurred_at: Date | null;
  context_tags: string | null;
  context_other: string | null;
  medication_name: string | null;
  medication_taken_ago: string | null;
  medication_unit: string | null;
  description: string | null;
  created_at: Date;
  updated_at: Date;
}

interface LocationRow {
  lesion_location_id: bigint;
  episode_id: bigint;
  body_part: string | null;
  occurred_at: Date | null;
  context_tags: string | null;
  context_other: string | null;
  medication_name: string | null;
  medication_taken_ago: string | null;
  medication_unit: string | null;
  created_at: Date;
  updated_at: Date;
}

function parseTimestamp(raw: string | null): Date | null {
  if (!raw) return null;
  const dt = new Date(raw);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function normalizeContext(
  contextTags: string | null,
  contextOther: string | null,
): { hoanCanh: string | null; hoanCanhKhac: string | null } {
  const tags = contextTags?.trim() || null;
  const other = contextOther?.trim() || null;
  if (tags === 'Khac') {
    return { hoanCanh: 'Khac', hoanCanhKhac: other ?? '-' };
  }
  if (!tags && other) {
    return { hoanCanh: 'Khac', hoanCanhKhac: other };
  }
  return { hoanCanh: tags, hoanCanhKhac: null };
}

function toEpisode(r: EpisodeRow): W8EpisodeRecord {
  return {
    episode_id: String(r.episode_id),
    medical_record_id: String(r.medical_record_id ?? 0),
    record_source: 'clinical',
    patient_id: String(r.patient_id),
    name: r.name ?? '',
    occurred_at: r.occurred_at ? r.occurred_at.toISOString() : null,
    context_tags: r.context_tags,
    context_other: r.context_other,
    medication_name: r.medication_name,
    medication_taken_ago: r.medication_taken_ago,
    medication_unit: r.medication_unit,
    description: r.description,
    created_at: r.created_at.toISOString(),
    updated_at: r.updated_at.toISOString(),
  };
}

function toLocation(r: LocationRow): W8LocationRecord {
  return {
    lesion_location_id: String(r.lesion_location_id),
    episode_id: String(r.episode_id),
    body_part: r.body_part ?? '',
    occurred_at: r.occurred_at ? r.occurred_at.toISOString() : null,
    context_tags: r.context_tags,
    context_other: r.context_other,
    medication_name: r.medication_name,
    medication_taken_ago: r.medication_taken_ago,
    medication_unit: r.medication_unit,
    created_at: r.created_at.toISOString(),
    updated_at: r.updated_at.toISOString(),
  };
}

interface EpisodeMeta {
  medical_record_id?: number;
  occurred_at?: string | null;
  context_tags?: string | null;
  context_other?: string | null;
}

interface LocationMeta {
  occurred_at?: string | null;
  context_tags?: string | null;
  context_other?: string | null;
}

@Injectable()
export class LegacyW8Repository {
  private readonly episodeMeta = new Map<number, EpisodeMeta>();
  private readonly locationMeta = new Map<number, LocationMeta>();

  constructor(private readonly prisma: PrismaService) {}

  private applyEpisodeMeta(row: EpisodeRow): W8EpisodeRecord {
    const base = toEpisode(row);
    const id = Number(row.episode_id);
    const meta = this.episodeMeta.get(id);
    return {
      ...base,
      medical_record_id:
        meta?.medical_record_id !== undefined
          ? String(meta.medical_record_id)
          : base.medical_record_id,
      occurred_at: meta?.occurred_at !== undefined ? meta.occurred_at : base.occurred_at,
      context_tags: meta?.context_tags !== undefined ? meta.context_tags : base.context_tags,
      context_other:
        meta?.context_other !== undefined
          ? meta.context_other
          : base.context_other === '-'
            ? null
            : base.context_other,
    };
  }

  private applyLocationMeta(row: LocationRow): W8LocationRecord {
    const base = toLocation(row);
    const id = Number(row.lesion_location_id);
    const meta = this.locationMeta.get(id);
    return {
      ...base,
      occurred_at: meta?.occurred_at !== undefined ? meta.occurred_at : base.occurred_at,
      context_tags: meta?.context_tags !== undefined ? meta.context_tags : base.context_tags,
      context_other:
        meta?.context_other !== undefined
          ? meta.context_other
          : base.context_other === '-'
            ? null
            : base.context_other,
    };
  }

  async findRecord(
    recordId: number,
    _clinicalOnly = false,
  ): Promise<{
    medical_record_id: number;
    patient_id: number;
    status: string;
    clinical: boolean;
  } | null> {
    const rows = await this.prisma.db.$queryRaw<
      { medical_record_id: bigint; patient_id: bigint; status: string }[]
    >`
      SELECT ma_ho_so AS medical_record_id, ma_benh_nhan AS patient_id, trang_thai AS status
      FROM hosobenhan
      WHERE ma_ho_so = ${toDbId(recordId)}
        AND loai_benh_an IN ('CAP', 'MAN')
        AND COALESCE(ly_do_huy, '') <> 'DELETED'
      LIMIT 1`;
    const row = rows[0];
    if (!row) return null;
    return {
      medical_record_id: Number(row.medical_record_id),
      patient_id: Number(row.patient_id),
      status: row.status,
      clinical: true,
    };
  }

  async createEpisode(input: {
    medicalRecordId: number;
    clinical: boolean;
    patientId: number;
    name: string;
    occurredAt: string | null;
    contextTags: string | null;
    contextOther: string | null;
    medicationName: string | null;
    medicationTakenAgo: string | null;
    medicationUnit: string | null;
    description: string | null;
  }): Promise<W8EpisodeRecord> {
    const recordId = toDbId(input.medicalRecordId);
    const recRows = await this.prisma.db.$queryRaw<{ loai_benh_an: string }[]>`
      SELECT loai_benh_an FROM hosobenhan WHERE ma_ho_so = ${recordId} LIMIT 1`;
    const maHoSoMan = recRows[0]?.loai_benh_an === 'MAN' ? recordId : null;
    const ctx = normalizeContext(input.contextTags, input.contextOther);
    const occurredAt = parseTimestamp(input.occurredAt);

    const rows = await this.prisma.db.$queryRaw<EpisodeRow[]>`
      INSERT INTO dottonthuongda (
        ma_benh_nhan,
        ma_ho_so_man,
        ten_dot_ton_thuong_da,
        thoi_diem_xuat_hien,
        hoan_canh_xuat_hien,
        hoan_canh_xuat_hien_khac,
        ten_thuoc_dung_gan_thoi_diem_xuat_hien,
        thoi_gian_dung_thuoc_truoc_khi_xuat_hien,
        don_vi_thoi_gian,
        chi_tiet_dot_ton_thuong
      ) VALUES (
        ${toDbId(input.patientId)},
        ${maHoSoMan},
        ${input.name},
        ${occurredAt},
        ${ctx.hoanCanh},
        ${ctx.hoanCanhKhac},
        ${input.medicationName},
        ${input.medicationTakenAgo},
        ${input.medicationUnit},
        ${input.description}
      )
      RETURNING
        ma_dot_ton_thuong_da AS episode_id,
        ${maHoSoMan ?? recordId}::bigint AS medical_record_id,
        ma_benh_nhan AS patient_id,
        ten_dot_ton_thuong_da AS name,
        thoi_diem_xuat_hien AS occurred_at,
        hoan_canh_xuat_hien AS context_tags,
        hoan_canh_xuat_hien_khac AS context_other,
        ten_thuoc_dung_gan_thoi_diem_xuat_hien AS medication_name,
        thoi_gian_dung_thuoc_truoc_khi_xuat_hien AS medication_taken_ago,
        don_vi_thoi_gian AS medication_unit,
        chi_tiet_dot_ton_thuong AS description,
        thoi_diem_tao AS created_at,
        thoi_diem_cap_nhat AS updated_at`;
    const created = rows[0]!;
    this.episodeMeta.set(Number(created.episode_id), {
      medical_record_id: input.medicalRecordId,
      occurred_at: input.occurredAt,
      context_tags: input.contextTags,
      context_other: input.contextOther,
    });
    return this.applyEpisodeMeta(created);
  }

  async listMyEpisodes(
    patientId: number,
    medicalRecordId?: number,
    _clinicalOnly = false,
  ): Promise<W8EpisodeRecord[]> {
    const pId = toDbId(patientId);
    const mId = medicalRecordId === undefined ? null : toDbId(medicalRecordId);
    const rows =
      mId === null
        ? await this.prisma.db.$queryRaw<EpisodeRow[]>`
            SELECT
              d.ma_dot_ton_thuong_da AS episode_id,
              COALESCE(
                d.ma_ho_so_man,
                (
                  SELECT h.ma_ho_so
                  FROM hosobenhan h
                  WHERE h.ma_benh_nhan = d.ma_benh_nhan AND h.loai_benh_an IN ('CAP', 'MAN')
                  ORDER BY h.ma_ho_so DESC
                  LIMIT 1
                )
              ) AS medical_record_id,
              d.ma_benh_nhan AS patient_id,
              d.ten_dot_ton_thuong_da AS name,
              d.thoi_diem_xuat_hien AS occurred_at,
              d.hoan_canh_xuat_hien AS context_tags,
              d.hoan_canh_xuat_hien_khac AS context_other,
              d.ten_thuoc_dung_gan_thoi_diem_xuat_hien AS medication_name,
              d.thoi_gian_dung_thuoc_truoc_khi_xuat_hien AS medication_taken_ago,
              d.don_vi_thoi_gian AS medication_unit,
              d.chi_tiet_dot_ton_thuong AS description,
              d.thoi_diem_tao AS created_at,
              d.thoi_diem_cap_nhat AS updated_at
            FROM dottonthuongda d
            WHERE d.ma_benh_nhan = ${pId}
            ORDER BY d.ma_dot_ton_thuong_da DESC`
        : await this.prisma.db.$queryRaw<EpisodeRow[]>`
            SELECT
              d.ma_dot_ton_thuong_da AS episode_id,
              COALESCE(d.ma_ho_so_man, ${mId}) AS medical_record_id,
              d.ma_benh_nhan AS patient_id,
              d.ten_dot_ton_thuong_da AS name,
              d.thoi_diem_xuat_hien AS occurred_at,
              d.hoan_canh_xuat_hien AS context_tags,
              d.hoan_canh_xuat_hien_khac AS context_other,
              d.ten_thuoc_dung_gan_thoi_diem_xuat_hien AS medication_name,
              d.thoi_gian_dung_thuoc_truoc_khi_xuat_hien AS medication_taken_ago,
              d.don_vi_thoi_gian AS medication_unit,
              d.chi_tiet_dot_ton_thuong AS description,
              d.thoi_diem_tao AS created_at,
              d.thoi_diem_cap_nhat AS updated_at
            FROM dottonthuongda d
            WHERE d.ma_benh_nhan = ${pId}
              AND (
                d.ma_ho_so_man = ${mId}
                OR (
                  d.ma_ho_so_man IS NULL
                  AND EXISTS (
                    SELECT 1 FROM hosobenhan h
                    WHERE h.ma_ho_so = ${mId} AND h.ma_benh_nhan = ${pId} AND h.loai_benh_an = 'CAP'
                  )
                )
              )
            ORDER BY d.ma_dot_ton_thuong_da DESC`;
    const mapped = rows.map((r) => this.applyEpisodeMeta(r));
    if (medicalRecordId !== undefined) {
      return mapped.filter((ep) => ep.medical_record_id === String(medicalRecordId));
    }
    return mapped;
  }

  async listEpisodesByRecord(recordId: number, _clinical: boolean): Promise<W8EpisodeRecord[]> {
    const rId = toDbId(recordId);
    const rows = await this.prisma.db.$queryRaw<EpisodeRow[]>`
      SELECT
        d.ma_dot_ton_thuong_da AS episode_id,
        COALESCE(d.ma_ho_so_man, ${rId}) AS medical_record_id,
        d.ma_benh_nhan AS patient_id,
        d.ten_dot_ton_thuong_da AS name,
        d.thoi_diem_xuat_hien AS occurred_at,
        d.hoan_canh_xuat_hien AS context_tags,
        d.hoan_canh_xuat_hien_khac AS context_other,
        d.ten_thuoc_dung_gan_thoi_diem_xuat_hien AS medication_name,
        d.thoi_gian_dung_thuoc_truoc_khi_xuat_hien AS medication_taken_ago,
        d.don_vi_thoi_gian AS medication_unit,
        d.chi_tiet_dot_ton_thuong AS description,
        d.thoi_diem_tao AS created_at,
        d.thoi_diem_cap_nhat AS updated_at
      FROM dottonthuongda d
      WHERE d.ma_ho_so_man = ${rId}
         OR (
           d.ma_ho_so_man IS NULL
           AND EXISTS (
             SELECT 1 FROM hosobenhan h
             WHERE h.ma_ho_so = ${rId} AND h.ma_benh_nhan = d.ma_benh_nhan AND h.loai_benh_an = 'CAP'
           )
         )
      ORDER BY d.ma_dot_ton_thuong_da DESC`;
    return rows
      .map((r) => this.applyEpisodeMeta(r))
      .filter((ep) => ep.medical_record_id === String(recordId));
  }

  async findEpisode(episodeId: number): Promise<W8EpisodeRecord | null> {
    const rows = await this.prisma.db.$queryRaw<EpisodeRow[]>`
      SELECT
        d.ma_dot_ton_thuong_da AS episode_id,
        COALESCE(
          d.ma_ho_so_man,
          (
            SELECT h.ma_ho_so
            FROM hosobenhan h
            WHERE h.ma_benh_nhan = d.ma_benh_nhan AND h.loai_benh_an IN ('CAP', 'MAN')
            ORDER BY h.ma_ho_so DESC
            LIMIT 1
          )
        ) AS medical_record_id,
        d.ma_benh_nhan AS patient_id,
        d.ten_dot_ton_thuong_da AS name,
        d.thoi_diem_xuat_hien AS occurred_at,
        d.hoan_canh_xuat_hien AS context_tags,
        d.hoan_canh_xuat_hien_khac AS context_other,
        d.ten_thuoc_dung_gan_thoi_diem_xuat_hien AS medication_name,
        d.thoi_gian_dung_thuoc_truoc_khi_xuat_hien AS medication_taken_ago,
        d.don_vi_thoi_gian AS medication_unit,
        d.chi_tiet_dot_ton_thuong AS description,
        d.thoi_diem_tao AS created_at,
        d.thoi_diem_cap_nhat AS updated_at
      FROM dottonthuongda d
      WHERE d.ma_dot_ton_thuong_da = ${toDbId(episodeId)}`;
    return rows[0] ? this.applyEpisodeMeta(rows[0]) : null;
  }

  async updateEpisode(
    episodeId: number,
    changes: Partial<{
      name: string;
      occurred_at: string | null;
      context_tags: string | null;
      context_other: string | null;
      medication_name: string | null;
      medication_taken_ago: string | null;
      medication_unit: string | null;
      description: string | null;
    }>,
  ): Promise<W8EpisodeRecord | null> {
    const cur = await this.findEpisode(episodeId);
    if (!cur) return null;
    const rawTags = changes.context_tags !== undefined ? changes.context_tags : cur.context_tags;
    const rawOther = changes.context_other !== undefined ? changes.context_other : cur.context_other;
    const ctx = normalizeContext(rawTags, rawOther);
    const nextOccurredRaw =
      changes.occurred_at !== undefined ? changes.occurred_at : cur.occurred_at;
    const occurredAt = parseTimestamp(nextOccurredRaw);

    await this.prisma.db.$executeRaw`
      UPDATE dottonthuongda
      SET ten_dot_ton_thuong_da = ${changes.name !== undefined ? changes.name : cur.name},
          thoi_diem_xuat_hien = ${occurredAt},
          hoan_canh_xuat_hien = ${ctx.hoanCanh},
          hoan_canh_xuat_hien_khac = ${ctx.hoanCanhKhac},
          ten_thuoc_dung_gan_thoi_diem_xuat_hien = ${changes.medication_name !== undefined ? changes.medication_name : cur.medication_name},
          thoi_gian_dung_thuoc_truoc_khi_xuat_hien = ${changes.medication_taken_ago !== undefined ? changes.medication_taken_ago : cur.medication_taken_ago},
          don_vi_thoi_gian = ${changes.medication_unit !== undefined ? changes.medication_unit : cur.medication_unit},
          chi_tiet_dot_ton_thuong = ${changes.description !== undefined ? changes.description : cur.description},
          thoi_diem_cap_nhat = CURRENT_TIMESTAMP
      WHERE ma_dot_ton_thuong_da = ${toDbId(episodeId)}`;
    const prevMeta = this.episodeMeta.get(episodeId) ?? {};
    this.episodeMeta.set(episodeId, {
      ...prevMeta,
      occurred_at: nextOccurredRaw,
      context_tags: rawTags,
      context_other: rawOther,
    });
    return this.findEpisode(episodeId);
  }

  async deleteEpisode(episodeId: number): Promise<boolean> {
    const id = toDbId(episodeId);
    return this.prisma.db.$transaction(async (tx) => {
      await tx.$executeRaw`DELETE FROM anhchuptonthuong WHERE ma_dot_ton_thuong_da = ${id}`;
      await tx.$executeRaw`DELETE FROM vitritonthuong WHERE ma_dot_ton_thuong_da = ${id}`;
      const count = await tx.$executeRaw`
        DELETE FROM dottonthuongda WHERE ma_dot_ton_thuong_da = ${id}`;
      return count > 0;
    });
  }

  // ---- Locations (vitritonthuong) ----

  async createLocation(input: {
    episodeId: number;
    bodyPart: string;
    occurredAt: string | null;
    contextTags: string | null;
    contextOther: string | null;
    medicationName: string | null;
    medicationTakenAgo: string | null;
    medicationUnit: string | null;
  }): Promise<W8LocationRecord> {
    const ctx = normalizeContext(input.contextTags, input.contextOther);
    const occurredAt = parseTimestamp(input.occurredAt);
    const rows = await this.prisma.db.$queryRaw<LocationRow[]>`
      INSERT INTO vitritonthuong (
        ma_dot_ton_thuong_da,
        vi_tri_co_the,
        thoi_diem_xuat_hien,
        hoan_canh_xuat_hien,
        hoan_canh_xuat_hien_khac,
        ten_thuoc_lien_quan,
        thoi_gian_dung_thuoc_truoc_khi_xuat_hien,
        don_vi_thoi_gian
      ) VALUES (
        ${toDbId(input.episodeId)},
        ${input.bodyPart},
        ${occurredAt},
        ${ctx.hoanCanh},
        ${ctx.hoanCanhKhac},
        ${input.medicationName},
        ${input.medicationTakenAgo},
        ${input.medicationUnit}
      )
      RETURNING
        ma_vi_tri_ton_thuong AS lesion_location_id,
        ma_dot_ton_thuong_da AS episode_id,
        vi_tri_co_the AS body_part,
        thoi_diem_xuat_hien AS occurred_at,
        hoan_canh_xuat_hien AS context_tags,
        hoan_canh_xuat_hien_khac AS context_other,
        ten_thuoc_lien_quan AS medication_name,
        thoi_gian_dung_thuoc_truoc_khi_xuat_hien AS medication_taken_ago,
        don_vi_thoi_gian AS medication_unit,
        thoi_diem_tao AS created_at,
        thoi_diem_cap_nhat AS updated_at`;
    const created = rows[0]!;
    this.locationMeta.set(Number(created.lesion_location_id), {
      occurred_at: input.occurredAt,
      context_tags: input.contextTags,
      context_other: input.contextOther,
    });
    return this.applyLocationMeta(created);
  }

  async findLocation(locationId: number): Promise<W8LocationRecord | null> {
    const rows = await this.prisma.db.$queryRaw<LocationRow[]>`
      SELECT
        ma_vi_tri_ton_thuong AS lesion_location_id,
        ma_dot_ton_thuong_da AS episode_id,
        vi_tri_co_the AS body_part,
        thoi_diem_xuat_hien AS occurred_at,
        hoan_canh_xuat_hien AS context_tags,
        hoan_canh_xuat_hien_khac AS context_other,
        ten_thuoc_lien_quan AS medication_name,
        thoi_gian_dung_thuoc_truoc_khi_xuat_hien AS medication_taken_ago,
        don_vi_thoi_gian AS medication_unit,
        thoi_diem_tao AS created_at,
        thoi_diem_cap_nhat AS updated_at
      FROM vitritonthuong
      WHERE ma_vi_tri_ton_thuong = ${toDbId(locationId)}`;
    return rows[0] ? this.applyLocationMeta(rows[0]) : null;
  }

  async listLocationsByEpisode(episodeId: number): Promise<W8LocationRecord[]> {
    const rows = await this.prisma.db.$queryRaw<LocationRow[]>`
      SELECT
        ma_vi_tri_ton_thuong AS lesion_location_id,
        ma_dot_ton_thuong_da AS episode_id,
        vi_tri_co_the AS body_part,
        thoi_diem_xuat_hien AS occurred_at,
        hoan_canh_xuat_hien AS context_tags,
        hoan_canh_xuat_hien_khac AS context_other,
        ten_thuoc_lien_quan AS medication_name,
        thoi_gian_dung_thuoc_truoc_khi_xuat_hien AS medication_taken_ago,
        don_vi_thoi_gian AS medication_unit,
        thoi_diem_tao AS created_at,
        thoi_diem_cap_nhat AS updated_at
      FROM vitritonthuong
      WHERE ma_dot_ton_thuong_da = ${toDbId(episodeId)}
      ORDER BY ma_vi_tri_ton_thuong ASC`;
    const locations = rows.map((r) => this.applyLocationMeta(r));
    if (locations.length === 0) return [];

    const ids = locations.map((l) => BigInt(l.lesion_location_id));
    const photos = await this.prisma.db.$queryRaw<
      {
        photo_id: bigint;
        lesion_location_id: bigint;
        attachment_id: bigint;
        file_url: string;
        milestone: string | null;
        itch_score: number | null;
        pain_score: number | null;
        burn_score: number | null;
        note: string | null;
        taken_at: Date;
        created_at: Date;
        updated_at: Date;
      }[]
    >`
      SELECT
        a.ma_anh AS photo_id,
        a.ma_vi_tri_ton_thuong AS lesion_location_id,
        a.ma_tep_dinh_kem AS attachment_id,
        COALESCE(a.url_anh, t.duong_dan_url, '/api/v1/image-attachments/view/' || a.ma_tep_dinh_kem::text) AS file_url,
        a.moc_tien_trien AS milestone,
        a.diem_ngua_nrs AS itch_score,
        a.diem_dau_nrs AS pain_score,
        a.diem_bong_rat_nrs AS burn_score,
        t.mo_ta_tep AS note,
        a.thoi_diem_chup AS taken_at,
        a.thoi_diem_tao AS created_at,
        a.thoi_diem_cap_nhat AS updated_at
      FROM anhchuptonthuong a
      JOIN tepdinhkem t ON t.ma_tep_dinh_kem = a.ma_tep_dinh_kem
      WHERE a.ma_vi_tri_ton_thuong = ANY(${ids}::bigint[])
      ORDER BY a.ma_anh ASC`;

    const byLoc = new Map<string, unknown[]>();
    for (const p of photos) {
      const k = String(p.lesion_location_id);
      const arr = byLoc.get(k) ?? [];
      arr.push({
        photo_id: String(p.photo_id),
        id: Number(p.photo_id),
        lesion_location_id: k,
        attachment_id: String(p.attachment_id),
        file_url: p.file_url,
        attachment: {
          attachment_id: String(p.attachment_id),
          file_url: p.file_url,
        },
        milestone: p.milestone ?? 'baseline',
        itch_score: p.itch_score,
        pain_score: p.pain_score,
        burn_score: p.burn_score,
        note: p.note,
        taken_at: p.taken_at.toISOString(),
        created_at: p.created_at.toISOString(),
        updated_at: p.updated_at.toISOString(),
      });
      byLoc.set(k, arr);
    }
    return locations.map((l) => ({ ...l, photos: byLoc.get(l.lesion_location_id) ?? [] }));
  }

  async updateLocation(
    locationId: number,
    changes: Partial<{
      body_part: string;
      occurred_at: string | null;
      context_tags: string | null;
      context_other: string | null;
      medication_name: string | null;
      medication_taken_ago: string | null;
      medication_unit: string | null;
    }>,
  ): Promise<W8LocationRecord | null> {
    const cur = await this.findLocation(locationId);
    if (!cur) return null;
    const rawTags = changes.context_tags !== undefined ? changes.context_tags : cur.context_tags;
    const rawOther = changes.context_other !== undefined ? changes.context_other : cur.context_other;
    const ctx = normalizeContext(rawTags, rawOther);
    const nextOccurredRaw =
      changes.occurred_at !== undefined ? changes.occurred_at : cur.occurred_at;
    const occurredAt = parseTimestamp(nextOccurredRaw);

    const rows = await this.prisma.db.$queryRaw<LocationRow[]>`
      UPDATE vitritonthuong
      SET vi_tri_co_the = ${changes.body_part !== undefined ? changes.body_part : cur.body_part},
          thoi_diem_xuat_hien = ${occurredAt},
          hoan_canh_xuat_hien = ${ctx.hoanCanh},
          hoan_canh_xuat_hien_khac = ${ctx.hoanCanhKhac},
          ten_thuoc_lien_quan = ${changes.medication_name !== undefined ? changes.medication_name : cur.medication_name},
          thoi_gian_dung_thuoc_truoc_khi_xuat_hien = ${changes.medication_taken_ago !== undefined ? changes.medication_taken_ago : cur.medication_taken_ago},
          don_vi_thoi_gian = ${changes.medication_unit !== undefined ? changes.medication_unit : cur.medication_unit},
          thoi_diem_cap_nhat = CURRENT_TIMESTAMP
      WHERE ma_vi_tri_ton_thuong = ${toDbId(locationId)}
      RETURNING
        ma_vi_tri_ton_thuong AS lesion_location_id,
        ma_dot_ton_thuong_da AS episode_id,
        vi_tri_co_the AS body_part,
        thoi_diem_xuat_hien AS occurred_at,
        hoan_canh_xuat_hien AS context_tags,
        hoan_canh_xuat_hien_khac AS context_other,
        ten_thuoc_lien_quan AS medication_name,
        thoi_gian_dung_thuoc_truoc_khi_xuat_hien AS medication_taken_ago,
        don_vi_thoi_gian AS medication_unit,
        thoi_diem_tao AS created_at,
        thoi_diem_cap_nhat AS updated_at`;
    if (!rows[0]) return null;
    this.locationMeta.set(locationId, {
      occurred_at: nextOccurredRaw,
      context_tags: rawTags,
      context_other: rawOther,
    });
    return this.applyLocationMeta(rows[0]);
  }

  async deleteLocation(locationId: number): Promise<boolean> {
    const id = toDbId(locationId);
    return this.prisma.db.$transaction(async (tx) => {
      await tx.$executeRaw`DELETE FROM anhchuptonthuong WHERE ma_vi_tri_ton_thuong = ${id}`;
      const count = await tx.$executeRaw`
        DELETE FROM vitritonthuong WHERE ma_vi_tri_ton_thuong = ${id}`;
      return count > 0;
    });
  }
}
