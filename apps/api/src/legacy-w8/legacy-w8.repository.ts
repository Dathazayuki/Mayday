import { Injectable } from '@nestjs/common';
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
  clinical_record_id: bigint | null;
  patient_id: bigint;
  name: string;
  occurred_at: string | null;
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
  body_part: string;
  occurred_at: string | null;
  context_tags: string | null;
  context_other: string | null;
  medication_name: string | null;
  medication_taken_ago: string | null;
  medication_unit: string | null;
  created_at: Date;
  updated_at: Date;
}

function toEpisode(r: EpisodeRow): W8EpisodeRecord {
  return {
    episode_id: String(r.episode_id),
    medical_record_id: String(r.clinical_record_id ?? r.medical_record_id),
    ...(r.clinical_record_id !== null && { record_source: 'clinical' }),
    patient_id: String(r.patient_id),
    name: r.name,
    occurred_at: r.occurred_at,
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
    body_part: r.body_part,
    occurred_at: r.occurred_at,
    context_tags: r.context_tags,
    context_other: r.context_other,
    medication_name: r.medication_name,
    medication_taken_ago: r.medication_taken_ago,
    medication_unit: r.medication_unit,
    created_at: r.created_at.toISOString(),
    updated_at: r.updated_at.toISOString(),
  };
}

@Injectable()
export class LegacyW8Repository {
  private ready?: Promise<void>;

  constructor(private readonly prisma: PrismaService) {}

  async ensureTables(): Promise<void> {
    if (!this.ready) {
      this.ready = this.createTables()
        .catch(async (err: unknown) => {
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
      ALTER TABLE w8_lesion_episodes
        ALTER COLUMN medical_record_id DROP NOT NULL,
        ADD COLUMN IF NOT EXISTS clinical_record_id BIGINT REFERENCES hosobenhan(ma_ho_so) ON DELETE CASCADE`;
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
  }

  async findRecord(recordId: number, clinicalOnly = false): Promise<{
    medical_record_id: number;
    patient_id: number;
    status: string;
    clinical: boolean;
  } | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<
      { medical_record_id: bigint; patient_id: bigint; status: string; clinical: boolean }[]
    >`
      SELECT medical_record_id, patient_id, status, false AS clinical
      FROM w6_medical_records WHERE medical_record_id = ${BigInt(recordId)} AND NOT ${clinicalOnly}
      UNION ALL
      SELECT ma_ho_so, ma_benh_nhan, trang_thai, true
      FROM hosobenhan WHERE ma_ho_so = ${BigInt(recordId)}
      ORDER BY clinical LIMIT 1`;
    return rows[0]
      ? {
          ...rows[0],
          medical_record_id: Number(rows[0].medical_record_id),
          patient_id: Number(rows[0].patient_id),
        }
      : null;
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
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<EpisodeRow[]>`
      INSERT INTO w8_lesion_episodes (
        medical_record_id, clinical_record_id, patient_id, name, occurred_at, context_tags, context_other,
        medication_name, medication_taken_ago, medication_unit, description
      ) VALUES (
        ${input.clinical ? null : BigInt(input.medicalRecordId)},
        ${input.clinical ? BigInt(input.medicalRecordId) : null},
        ${BigInt(input.patientId)}, ${input.name},
        ${input.occurredAt}, ${input.contextTags}, ${input.contextOther},
        ${input.medicationName}, ${input.medicationTakenAgo}, ${input.medicationUnit}, ${input.description}
      ) RETURNING *`;
    return toEpisode(rows[0]!);
  }

  async listMyEpisodes(patientId: number, medicalRecordId?: number, clinicalOnly = false): Promise<W8EpisodeRecord[]> {
    await this.ensureTables();
    const mId = medicalRecordId === undefined ? null : BigInt(medicalRecordId);
    const rows = await this.prisma.db.$queryRaw<EpisodeRow[]>`
      SELECT * FROM w8_lesion_episodes
      WHERE patient_id = ${BigInt(patientId)}
        AND (${mId}::bigint IS NULL OR COALESCE(clinical_record_id, medical_record_id) = ${mId})
        AND (NOT ${clinicalOnly} OR clinical_record_id IS NOT NULL)
      ORDER BY episode_id DESC`;
    return rows.map(toEpisode);
  }

  async listEpisodesByRecord(recordId: number, clinical: boolean): Promise<W8EpisodeRecord[]> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<EpisodeRow[]>`
      SELECT * FROM w8_lesion_episodes
      WHERE CASE WHEN ${clinical} THEN clinical_record_id ELSE medical_record_id END = ${BigInt(recordId)}
      ORDER BY episode_id DESC`;
    return rows.map(toEpisode);
  }

  async findEpisode(episodeId: number): Promise<W8EpisodeRecord | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<EpisodeRow[]>`
      SELECT * FROM w8_lesion_episodes WHERE episode_id = ${BigInt(episodeId)}`;
    return rows[0] ? toEpisode(rows[0]) : null;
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
    await this.ensureTables();
    const cur = await this.findEpisode(episodeId);
    if (!cur) return null;
    const rows = await this.prisma.db.$queryRaw<EpisodeRow[]>`
      UPDATE w8_lesion_episodes
      SET name = ${changes.name !== undefined ? changes.name : cur.name},
          occurred_at = ${changes.occurred_at !== undefined ? changes.occurred_at : cur.occurred_at},
          context_tags = ${changes.context_tags !== undefined ? changes.context_tags : cur.context_tags},
          context_other = ${changes.context_other !== undefined ? changes.context_other : cur.context_other},
          medication_name = ${changes.medication_name !== undefined ? changes.medication_name : cur.medication_name},
          medication_taken_ago = ${changes.medication_taken_ago !== undefined ? changes.medication_taken_ago : cur.medication_taken_ago},
          medication_unit = ${changes.medication_unit !== undefined ? changes.medication_unit : cur.medication_unit},
          description = ${changes.description !== undefined ? changes.description : cur.description},
          updated_at = CURRENT_TIMESTAMP
      WHERE episode_id = ${BigInt(episodeId)}
      RETURNING *`;
    return rows[0] ? toEpisode(rows[0]) : null;
  }

  async deleteEpisode(episodeId: number): Promise<boolean> {
    await this.ensureTables();
    const count = await this.prisma.db.$executeRaw`
      DELETE FROM w8_lesion_episodes WHERE episode_id = ${BigInt(episodeId)}`;
    return count > 0;
  }

  // ---- Locations ----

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
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<LocationRow[]>`
      INSERT INTO w8_lesion_locations (
        episode_id, body_part, occurred_at, context_tags, context_other,
        medication_name, medication_taken_ago, medication_unit
      ) VALUES (
        ${BigInt(input.episodeId)}, ${input.bodyPart},
        ${input.occurredAt}, ${input.contextTags}, ${input.contextOther},
        ${input.medicationName}, ${input.medicationTakenAgo}, ${input.medicationUnit}
      ) RETURNING *`;
    return toLocation(rows[0]!);
  }

  async findLocation(locationId: number): Promise<W8LocationRecord | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<LocationRow[]>`
      SELECT * FROM w8_lesion_locations WHERE lesion_location_id = ${BigInt(locationId)}`;
    return rows[0] ? toLocation(rows[0]) : null;
  }

  async listLocationsByEpisode(episodeId: number): Promise<W8LocationRecord[]> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<LocationRow[]>`
      SELECT * FROM w8_lesion_locations
      WHERE episode_id = ${BigInt(episodeId)}
      ORDER BY lesion_location_id ASC`;
    const locations = rows.map(toLocation);
    const hasPhotos = await this.prisma.db.$queryRaw<{ t: string | null }[]>`
      SELECT to_regclass('w9_lesion_photos')::text AS t`;
    if (!hasPhotos[0]?.t || locations.length === 0) {
      return locations.map((l) => ({ ...l, photos: [] }));
    }
    const ids = locations.map((l) => BigInt(l.lesion_location_id));
    const photos = await this.prisma.db.$queryRaw<
      {
        photo_id: bigint;
        lesion_location_id: bigint;
        attachment_id: bigint;
        file_url: string;
        milestone: string;
        itch_score: number | null;
        pain_score: number | null;
        burn_score: number | null;
        note: string | null;
        taken_at: string | null;
        created_at: Date;
        updated_at: Date;
      }[]
    >`SELECT * FROM w9_lesion_photos WHERE lesion_location_id = ANY(${ids}::bigint[]) ORDER BY photo_id ASC`;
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
        milestone: p.milestone,
        itch_score: p.itch_score,
        pain_score: p.pain_score,
        burn_score: p.burn_score,
        note: p.note,
        taken_at: p.taken_at,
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
    await this.ensureTables();
    const cur = await this.findLocation(locationId);
    if (!cur) return null;
    const rows = await this.prisma.db.$queryRaw<LocationRow[]>`
      UPDATE w8_lesion_locations
      SET body_part = ${changes.body_part !== undefined ? changes.body_part : cur.body_part},
          occurred_at = ${changes.occurred_at !== undefined ? changes.occurred_at : cur.occurred_at},
          context_tags = ${changes.context_tags !== undefined ? changes.context_tags : cur.context_tags},
          context_other = ${changes.context_other !== undefined ? changes.context_other : cur.context_other},
          medication_name = ${changes.medication_name !== undefined ? changes.medication_name : cur.medication_name},
          medication_taken_ago = ${changes.medication_taken_ago !== undefined ? changes.medication_taken_ago : cur.medication_taken_ago},
          medication_unit = ${changes.medication_unit !== undefined ? changes.medication_unit : cur.medication_unit},
          updated_at = CURRENT_TIMESTAMP
      WHERE lesion_location_id = ${BigInt(locationId)}
      RETURNING *`;
    return rows[0] ? toLocation(rows[0]) : null;
  }

  async deleteLocation(locationId: number): Promise<boolean> {
    await this.ensureTables();
    const count = await this.prisma.db.$executeRaw`
      DELETE FROM w8_lesion_locations WHERE lesion_location_id = ${BigInt(locationId)}`;
    return count > 0;
  }
}
