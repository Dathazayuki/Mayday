import { Injectable } from '@nestjs/common';
import { AppException, notFound } from '../common/app.exception.js';
import { MAX_ID } from '../common/id.js';
import { parseLesionTimestamp } from '../common/lesion-timestamp.js';
import { RolesRepository } from '../roles/roles.repository.js';
import {
  LegacyW8Repository,
  type W8EpisodeRecord,
  type W8LocationRecord,
} from './legacy-w8.repository.js';

const HTML_TAG_RE = /<[a-zA-Z!/][^>]*>/;
const VALID_MED_UNITS = new Set(['minute', 'hour', 'day', 'week', 'month', 'year']);
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

function asObj(body: unknown): Record<string, unknown> {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppException('2007');
  }
  return body as Record<string, unknown>;
}

function parsePositiveId(raw: unknown, field: string, required = true): number | undefined {
  if (raw === undefined || raw === null || raw === '') {
    if (required) throw new AppException('2001', { field });
    return undefined;
  }
  if (typeof raw === 'boolean' || typeof raw === 'object') {
    throw new AppException('2002', { field });
  }
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw)) throw new AppException('2002', { field });
    if (raw < 1 || raw > MAX_ID) throw new AppException('2003', { field });
    return raw;
  }
  if (typeof raw === 'string') {
    if (!/^-?\d+$/.test(raw)) throw new AppException('2002', { field });
    const n = Number(raw);
    if (n < 1 || n > MAX_ID) throw new AppException('2003', { field });
    return n;
  }
  throw new AppException('2002', { field });
}

function parseParamId(raw: string, field = 'id'): number {
  if (/^-?\d+$/.test(raw)) {
    const n = Number(raw);
    if (n < 1 || n > MAX_ID) throw new AppException('2003', { field });
    return n;
  }
  throw new AppException('2002', { field });
}

function validateOptionalText(
  val: unknown,
  field: string,
  maxLen: number,
  allowHtml = false,
): string | null | undefined {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val !== 'string') throw new AppException('2002', { field });
  if (val.length > maxLen) throw new AppException('2003', { field });
  if (!allowHtml && HTML_TAG_RE.test(val)) throw new AppException('2003', { field });
  return val;
}

function validateOccurredAt(val: unknown): string | null | undefined {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val !== 'string') throw new AppException('2002', { field: 'occurred_at' });
  const trimmed = val.trim();
  if (!DATETIME_RE.test(trimmed)) throw new AppException('2006', { field: 'occurred_at' });
  const parsed = parseLesionTimestamp(trimmed);
  if (Number.isNaN(parsed)) throw new AppException('2006', { field: 'occurred_at' });
  if (parsed > Date.now() + 60_000) throw new AppException('2003', { field: 'occurred_at' });
  return val;
}

function validateMedAgo(val: unknown): string | null | undefined {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val !== 'string') throw new AppException('2002', { field: 'medication_taken_ago' });
  const trimmed = val.trim();
  if (!/^\d+$/.test(trimmed)) throw new AppException('2003', { field: 'medication_taken_ago' });
  const n = Number(trimmed);
  if (n < 1 || n > 9999) throw new AppException('2003', { field: 'medication_taken_ago' });
  return val;
}

function validateMedUnit(val: unknown): string | null | undefined {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val !== 'string') throw new AppException('2002', { field: 'medication_unit' });
  if (!VALID_MED_UNITS.has(val)) throw new AppException('2003', { field: 'medication_unit' });
  return val;
}

function validateContextTags(val: unknown): string | null | undefined {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val !== 'string') throw new AppException('2002', { field: 'context_tags' });
  let parsed: unknown;
  try {
    parsed = JSON.parse(val);
  } catch {
    throw new AppException('2003', { field: 'context_tags' });
  }
  if (!Array.isArray(parsed) || parsed.length > 20) {
    throw new AppException('2003', { field: 'context_tags' });
  }
  for (const item of parsed) {
    if (typeof item !== 'string' || item.trim() === '' || item.length > 50 || HTML_TAG_RE.test(item)) {
      throw new AppException('2003', { field: 'context_tags' });
    }
  }
  return val;
}

function assertMedPair(ago: string | null | undefined, unit: string | null | undefined): void {
  const hasAgo = ago !== undefined && ago !== null;
  const hasUnit = unit !== undefined && unit !== null;
  if (hasAgo !== hasUnit) {
    throw new AppException('2001', { field: hasAgo ? 'medication_unit' : 'medication_taken_ago' });
  }
}

@Injectable()
export class LegacyW8Service {
  constructor(
    private readonly repo: LegacyW8Repository,
    private readonly roles: RolesRepository,
  ) {}

  private async roleOf(roleId: number): Promise<string> {
    const r = await this.roles.findById(roleId);
    return r?.name ?? '';
  }

  private assertWriteRole(roleName: string): void {
    if (roleName !== 'benh_nhan' && roleName !== 'bac_si' && roleName !== 'dieu_duong') {
      throw new AppException('3101');
    }
  }

  private assertOwnerOrStaff(roleName: string, userId: number, patientId: number): void {
    if (roleName === 'benh_nhan' && userId !== patientId) {
      throw new AppException('3106');
    }
  }

  private assertOpenRecord(status: string): void {
    if (status === 'completed' || status === 'cancelled') {
      throw new AppException('4003');
    }
  }

  // ---- Episodes ----

  async createEpisode(userId: number, roleId: number, rawBody: unknown): Promise<W8EpisodeRecord> {
    const roleName = await this.roleOf(roleId);
    this.assertWriteRole(roleName);
    const body = asObj(rawBody);
    const recordId = parsePositiveId(body.medical_record_id, 'medical_record_id', true)!;

    if (body.name === undefined || body.name === null || (typeof body.name === 'string' && body.name.trim() === '')) {
      throw new AppException('7004');
    }
    if (typeof body.name !== 'string') throw new AppException('2002', { field: 'name' });
    if (body.name.length > 100 || HTML_TAG_RE.test(body.name)) {
      throw new AppException('2003', { field: 'name' });
    }

    const occurredAt = validateOccurredAt(body.occurred_at) ?? null;
    const contextTags = validateContextTags(body.context_tags) ?? null;
    const contextOther = validateOptionalText(body.context_other, 'context_other', 255) ?? null;
    const medicationName = validateOptionalText(body.medication_name, 'medication_name', 100) ?? null;
    const medicationTakenAgo = validateMedAgo(body.medication_taken_ago) ?? null;
    const medicationUnit = validateMedUnit(body.medication_unit) ?? null;
    assertMedPair(medicationTakenAgo, medicationUnit);
    const description = validateOptionalText(body.description, 'description', 1000) ?? null;

    const rec = await this.repo.findRecord(recordId, body.record_source === 'clinical');
    if (!rec) throw notFound();
    this.assertOwnerOrStaff(roleName, userId, rec.patient_id);
    this.assertOpenRecord(rec.status);

    return this.repo.createEpisode({
      medicalRecordId: rec.medical_record_id,
      clinical: rec.clinical,
      patientId: rec.patient_id,
      name: body.name,
      occurredAt,
      contextTags,
      contextOther,
      medicationName,
      medicationTakenAgo,
      medicationUnit,
      description,
    });
  }

  async listMyEpisodes(userId: number, roleId: number, medicalRecordIdRaw?: string, clinicalOnly = false): Promise<W8EpisodeRecord[]> {
    const roleName = await this.roleOf(roleId);
    if (roleName !== 'benh_nhan') throw new AppException('3104');
    const recordId = parsePositiveId(medicalRecordIdRaw, 'medical_record_id', false);
    return this.repo.listMyEpisodes(userId, recordId, clinicalOnly);
  }

  async listEpisodesByRecord(_userId: number, roleId: number, recordIdRaw: string, clinicalOnly = false): Promise<W8EpisodeRecord[]> {
    const roleName = await this.roleOf(roleId);
    if (roleName === 'benh_nhan') throw new AppException('3101');
    const recordId = parseParamId(recordIdRaw, 'medical_record_id');
    const rec = await this.repo.findRecord(recordId, clinicalOnly);
    if (!rec) throw notFound();
    const episodes = await this.repo.listEpisodesByRecord(recordId, rec.clinical);
    return episodes.map((episode) => ({ ...episode, id: episode.episode_id }));
  }

  async getEpisode(userId: number, roleId: number, episodeIdRaw: string): Promise<W8EpisodeRecord> {
    const roleName = await this.roleOf(roleId);
    const episodeId = parseParamId(episodeIdRaw, 'episode_id');
    const ep = await this.repo.findEpisode(episodeId);
    if (!ep) throw notFound();
    this.assertOwnerOrStaff(roleName, userId, Number(ep.patient_id));
    const [locations, record] = await Promise.all([
      this.repo.listLocationsByEpisode(episodeId),
      this.repo.findRecord(Number(ep.medical_record_id), ep.record_source === 'clinical'),
    ]);
    return { ...ep, locations, record_status: record?.status };
  }

  async updateEpisode(
    userId: number,
    roleId: number,
    episodeIdRaw: string,
    rawBody: unknown,
  ): Promise<W8EpisodeRecord> {
    const roleName = await this.roleOf(roleId);
    this.assertWriteRole(roleName);
    const episodeId = parseParamId(episodeIdRaw, 'episode_id');
    const body = asObj(rawBody);

    const editable = [
      'name',
      'occurred_at',
      'context_tags',
      'context_other',
      'medication_name',
      'medication_taken_ago',
      'medication_unit',
      'description',
    ];
    if (!editable.some((k) => body[k] !== undefined)) {
      throw new AppException('2001');
    }

    const changes: Record<string, string | null | undefined> = {};
    if (body.name !== undefined) {
      if (body.name === null || (typeof body.name === 'string' && body.name.trim() === '')) {
        throw new AppException('7004');
      }
      if (typeof body.name !== 'string') throw new AppException('2002', { field: 'name' });
      if (body.name.length > 100 || HTML_TAG_RE.test(body.name)) {
        throw new AppException('2003', { field: 'name' });
      }
      changes.name = body.name;
    }
    if (body.occurred_at !== undefined) changes.occurred_at = validateOccurredAt(body.occurred_at);
    if (body.context_tags !== undefined) changes.context_tags = validateContextTags(body.context_tags);
    if (body.context_other !== undefined) {
      changes.context_other = validateOptionalText(body.context_other, 'context_other', 255);
    }
    if (body.medication_name !== undefined) {
      changes.medication_name = validateOptionalText(body.medication_name, 'medication_name', 100);
    }
    if (body.medication_taken_ago !== undefined) {
      changes.medication_taken_ago = validateMedAgo(body.medication_taken_ago);
    }
    if (body.medication_unit !== undefined) {
      changes.medication_unit = validateMedUnit(body.medication_unit);
    }
    if (body.description !== undefined) {
      changes.description = validateOptionalText(body.description, 'description', 1000);
    }

    const ep = await this.repo.findEpisode(episodeId);
    if (!ep) throw notFound();
    this.assertOwnerOrStaff(roleName, userId, Number(ep.patient_id));
    const rec = await this.repo.findRecord(Number(ep.medical_record_id), ep.record_source === 'clinical');
    if (!rec) throw notFound();
    this.assertOpenRecord(rec.status);

    const nextAgo = changes.medication_taken_ago !== undefined ? changes.medication_taken_ago : ep.medication_taken_ago;
    const nextUnit = changes.medication_unit !== undefined ? changes.medication_unit : ep.medication_unit;
    assertMedPair(nextAgo, nextUnit);

    const updated = await this.repo.updateEpisode(episodeId, changes);
    if (!updated) throw notFound();
    return updated;
  }

  async deleteEpisode(userId: number, roleId: number, episodeIdRaw: string): Promise<void> {
    const roleName = await this.roleOf(roleId);
    this.assertWriteRole(roleName);
    const episodeId = parseParamId(episodeIdRaw, 'episode_id');
    const ep = await this.repo.findEpisode(episodeId);
    if (!ep) throw notFound();
    this.assertOwnerOrStaff(roleName, userId, Number(ep.patient_id));
    const rec = await this.repo.findRecord(Number(ep.medical_record_id), ep.record_source === 'clinical');
    if (rec) this.assertOpenRecord(rec.status);
    await this.repo.deleteEpisode(episodeId);
  }

  // ---- Locations ----

  async createLocation(userId: number, roleId: number, rawBody: unknown): Promise<W8LocationRecord> {
    const roleName = await this.roleOf(roleId);
    this.assertWriteRole(roleName);
    const body = asObj(rawBody);
    const episodeId = parsePositiveId(body.episode_id, 'episode_id', true)!;

    if (
      body.body_part === undefined ||
      body.body_part === null ||
      (typeof body.body_part === 'string' && body.body_part.trim() === '')
    ) {
      throw new AppException('7005');
    }
    if (typeof body.body_part !== 'string') throw new AppException('2002', { field: 'body_part' });
    if (body.body_part.length > 100 || HTML_TAG_RE.test(body.body_part)) {
      throw new AppException('2003', { field: 'body_part' });
    }

    const occurredAt = validateOccurredAt(body.occurred_at) ?? null;
    const contextTags = validateContextTags(body.context_tags) ?? null;
    const contextOther = validateOptionalText(body.context_other, 'context_other', 255) ?? null;
    const medicationName = validateOptionalText(body.medication_name, 'medication_name', 100) ?? null;
    const medicationTakenAgo = validateMedAgo(body.medication_taken_ago) ?? null;
    const medicationUnit = validateMedUnit(body.medication_unit) ?? null;
    assertMedPair(medicationTakenAgo, medicationUnit);

    const ep = await this.repo.findEpisode(episodeId);
    if (!ep) throw notFound();
    this.assertOwnerOrStaff(roleName, userId, Number(ep.patient_id));
    const rec = await this.repo.findRecord(Number(ep.medical_record_id), ep.record_source === 'clinical');
    if (!rec) throw notFound();
    this.assertOpenRecord(rec.status);

    return this.repo.createLocation({
      episodeId,
      bodyPart: body.body_part,
      occurredAt,
      contextTags,
      contextOther,
      medicationName,
      medicationTakenAgo,
      medicationUnit,
    });
  }

  async listLocationsByEpisode(userId: number, roleId: number, episodeIdRaw: string): Promise<W8LocationRecord[]> {
    const roleName = await this.roleOf(roleId);
    const episodeId = parseParamId(episodeIdRaw, 'episode_id');
    const ep = await this.repo.findEpisode(episodeId);
    if (!ep) throw notFound();
    this.assertOwnerOrStaff(roleName, userId, Number(ep.patient_id));
    return this.repo.listLocationsByEpisode(episodeId);
  }

  async updateLocation(
    userId: number,
    roleId: number,
    locationIdRaw: string,
    rawBody: unknown,
  ): Promise<W8LocationRecord> {
    const roleName = await this.roleOf(roleId);
    this.assertWriteRole(roleName);
    const locationId = parseParamId(locationIdRaw, 'lesion_location_id');
    const body = asObj(rawBody);

    const editable = [
      'body_part',
      'occurred_at',
      'context_tags',
      'context_other',
      'medication_name',
      'medication_taken_ago',
      'medication_unit',
    ];
    if (!editable.some((k) => body[k] !== undefined)) {
      throw new AppException('2001');
    }

    const changes: Record<string, string | null | undefined> = {};
    if (body.body_part !== undefined) {
      if (body.body_part === null || (typeof body.body_part === 'string' && body.body_part.trim() === '')) {
        throw new AppException('7005');
      }
      if (typeof body.body_part !== 'string') throw new AppException('2002', { field: 'body_part' });
      if (body.body_part.length > 100 || HTML_TAG_RE.test(body.body_part)) {
        throw new AppException('2003', { field: 'body_part' });
      }
      changes.body_part = body.body_part;
    }
    if (body.occurred_at !== undefined) changes.occurred_at = validateOccurredAt(body.occurred_at);
    if (body.context_tags !== undefined) changes.context_tags = validateContextTags(body.context_tags);
    if (body.context_other !== undefined) {
      changes.context_other = validateOptionalText(body.context_other, 'context_other', 255);
    }
    if (body.medication_name !== undefined) {
      changes.medication_name = validateOptionalText(body.medication_name, 'medication_name', 100);
    }
    if (body.medication_taken_ago !== undefined) {
      changes.medication_taken_ago = validateMedAgo(body.medication_taken_ago);
    }
    if (body.medication_unit !== undefined) {
      changes.medication_unit = validateMedUnit(body.medication_unit);
    }

    const loc = await this.repo.findLocation(locationId);
    if (!loc) throw notFound();
    const ep = await this.repo.findEpisode(Number(loc.episode_id));
    if (!ep) throw notFound();
    this.assertOwnerOrStaff(roleName, userId, Number(ep.patient_id));
    const rec = await this.repo.findRecord(Number(ep.medical_record_id), ep.record_source === 'clinical');
    if (rec) this.assertOpenRecord(rec.status);

    const nextAgo = changes.medication_taken_ago !== undefined ? changes.medication_taken_ago : loc.medication_taken_ago;
    const nextUnit = changes.medication_unit !== undefined ? changes.medication_unit : loc.medication_unit;
    assertMedPair(nextAgo, nextUnit);

    const updated = await this.repo.updateLocation(locationId, changes);
    if (!updated) throw notFound();
    return updated;
  }

  async deleteLocation(userId: number, roleId: number, locationIdRaw: string): Promise<void> {
    const roleName = await this.roleOf(roleId);
    this.assertWriteRole(roleName);
    const locationId = parseParamId(locationIdRaw, 'lesion_location_id');
    const loc = await this.repo.findLocation(locationId);
    if (!loc) throw notFound();
    const ep = await this.repo.findEpisode(Number(loc.episode_id));
    if (!ep) throw notFound();
    this.assertOwnerOrStaff(roleName, userId, Number(ep.patient_id));
    const rec = await this.repo.findRecord(Number(ep.medical_record_id), ep.record_source === 'clinical');
    if (rec) this.assertOpenRecord(rec.status);
    await this.repo.deleteLocation(locationId);
  }
}
