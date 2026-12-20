import { Injectable, StreamableFile } from '@nestjs/common';
import { vietnamDate } from '@drmayday/shared';
import { AppException, notFound } from '../common/app.exception.js';
import { MAX_ID } from '../common/id.js';
import { parseLesionTimestamp } from '../common/lesion-timestamp.js';
import { RolesRepository } from '../roles/roles.repository.js';
import { testHooksEnabled, testHooksState } from '../test-hooks/test-hooks.state.js';
import {
  LegacyW9Repository,
  type W9AnswerImageRecord,
  type W9AttachmentRecord,
  type W9PhotoRecord,
  type W9Uas7Record,
} from './legacy-w9.repository.js';

export interface UploadedImageFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_BATCH_UPLOAD = 10;
const MAX_ANSWER_IMAGES = 10;
const VALID_MILESTONES = new Set(['start', 'peak', 'normal']);
const HTML_TAG_RE = /<[a-zA-Z!/][^>]*>/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

function asObj(body: unknown): Record<string, unknown> {
  if (body === undefined || body === null) return {};
  if (typeof body !== 'object' || Array.isArray(body)) throw new AppException('2007');
  return body as Record<string, unknown>;
}

function parseParamId(raw: string, field = 'id'): number {
  if (/^-?\d+$/.test(raw)) {
    const n = Number(raw);
    if (n < 1 || n > MAX_ID) throw new AppException('2003', { field });
    return n;
  }
  throw new AppException('2002', { field });
}

function parseBodyId(raw: unknown, field: string, required = true): number | undefined {
  if (raw === undefined || raw === null || raw === '') {
    if (required) throw new AppException('2001', { field });
    return undefined;
  }
  if (typeof raw === 'boolean' || typeof raw === 'object') throw new AppException('2002', { field });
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

function detectImageMime(buf: Buffer): string | null {
  if (!buf || buf.length < 4) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function isValidIsoDate(s: string): boolean {
  if (!ISO_DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m! - 1 && dt.getUTCDate() === d;
}

function parseScore03(val: unknown, field: string, errCode: '5003' | '5004'): number {
  if (val === undefined || val === null || val === '') throw new AppException('2001', { field });
  if (typeof val !== 'string') throw new AppException('2002', { field });
  if (!/^-?\d+$/.test(val.trim())) throw new AppException('2003', { field });
  const n = Number(val.trim());
  if (n < 0 || n > 3) throw new AppException(errCode, { field });
  return n;
}

function parsePhotoScore(value: unknown, field: string, max: number, rangeCode: '2003' | '7007'): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new AppException('2002', { field });
  if (!/^-?\d+$/.test(value)) throw new AppException('2003', { field });
  const score = Number(value);
  if (score < 0 || score > max) throw new AppException(rangeCode, { field });
  return score;
}

function severityLabel(weekScore: number): string {
  if (weekScore <= 0) return 'Không có';
  if (weekScore <= 15) return 'Nhẹ';
  if (weekScore <= 27) return 'Trung bình';
  return 'Nặng';
}

@Injectable()
export class LegacyW9Service {
  constructor(
    private readonly repo: LegacyW9Repository,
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

  private assertOwnerOrStaff(roleName: string, userId: number, ownerId: number): void {
    if (roleName === 'benh_nhan' && userId !== ownerId) {
      throw new AppException('3106');
    }
  }

  private assertOpenRecord(status: string): void {
    if (status === 'completed' || status === 'cancelled') {
      throw new AppException('4003');
    }
  }

  private validateImageFile(file: UploadedImageFile | undefined): string {
    if (!file || !file.buffer || file.size === 0 || file.buffer.length === 0) {
      throw new AppException('6001');
    }
    if (file.size > MAX_FILE_SIZE || file.buffer.length > MAX_FILE_SIZE) {
      throw new AppException('6003');
    }
    const detected = detectImageMime(file.buffer);
    if (!detected) throw new AppException('6002');
    return detected;
  }

  private decodeFileName(name: string | undefined, fallback: string): string {
    if (!name) return fallback;
    try {
      return Buffer.from(name, 'latin1').toString('utf8');
    } catch {
      return name;
    }
  }

  // ---- Image Attachments ----

  async uploadSingle(
    userId: number,
    roleId: number,
    file: UploadedImageFile | undefined,
    rawBody: unknown,
    contentType?: string,
  ): Promise<W9AttachmentRecord> {
    if (!contentType || !contentType.toLowerCase().includes('multipart/form-data')) {
      throw new AppException('2007');
    }
    const roleName = await this.roleOf(roleId);
    const body = asObj(rawBody);
    if (!file && body.file !== undefined) {
      throw new AppException('2002', { field: 'file' });
    }
    const mime = this.validateImageFile(file);

    if (body.media_type !== undefined && body.media_type !== null && body.media_type !== '') {
      if (typeof body.media_type !== 'string') throw new AppException('2002', { field: 'media_type' });
      if (body.media_type !== 'image') throw new AppException('2003', { field: 'media_type' });
    }

    let medicalRecordId: number | null = null;
    if (body.medical_record_id !== undefined && body.medical_record_id !== null && body.medical_record_id !== '') {
      medicalRecordId = parseBodyId(body.medical_record_id, 'medical_record_id', false) ?? null;
      if (medicalRecordId !== null) {
        const rec = await this.repo.findRecord(medicalRecordId, body.record_source === 'clinical');
        if (!rec) throw notFound();
        this.assertOwnerOrStaff(roleName, userId, rec.patient_id);
      }
    }

    let questionId: string | null = null;
    if (body.question_id !== undefined && body.question_id !== null && body.question_id !== '') {
      if (typeof body.question_id !== 'string') throw new AppException('2002', { field: 'question_id' });
      if (body.question_id.length > 50 || HTML_TAG_RE.test(body.question_id)) {
        throw new AppException('2003', { field: 'question_id' });
      }
      if (!(await this.repo.findQuestion(body.question_id))) throw notFound();
      questionId = body.question_id;
    }

    let category: string | null = null;
    if (body.category !== undefined && body.category !== null && body.category !== '') {
      if (typeof body.category !== 'string') throw new AppException('2002', { field: 'category' });
      if (body.category.length > 50 || HTML_TAG_RE.test(body.category)) {
        throw new AppException('2003', { field: 'category' });
      }
      category = body.category;
    }

    let description: string | null = null;
    if (body.description !== undefined && body.description !== null && body.description !== '') {
      if (typeof body.description !== 'string') throw new AppException('2002', { field: 'description' });
      if (body.description.length > 255 || HTML_TAG_RE.test(body.description)) {
        throw new AppException('2003', { field: 'description' });
      }
      description = body.description;
    }

    if (testHooksEnabled() && testHooksState.minioFailure) {
      throw new AppException('6007');
    }

    return this.repo.createAttachment({
      userId,
      medicalRecordId,
      questionId,
      category,
      description,
      fileName: this.decodeFileName(file!.originalname, 'upload.jpg'),
      fileType: mime,
      fileSize: file!.buffer.length,
      fileData: file!.buffer,
    });
  }

  async uploadMultiple(
    userId: number,
    roleId: number,
    files: UploadedImageFile[] | undefined,
    rawBody: unknown,
    contentType?: string,
  ): Promise<W9AttachmentRecord[]> {
    if (!contentType || !contentType.toLowerCase().includes('multipart/form-data')) {
      throw new AppException('2007');
    }
    const roleName = await this.roleOf(roleId);
    const body = asObj(rawBody);
    const targetUserId = parseBodyId(body.user_id, 'user_id', true)!;
    this.assertOwnerOrStaff(roleName, userId, targetUserId);
    if (!files || files.length === 0) throw new AppException('6001');
    if (files.length > MAX_BATCH_UPLOAD) throw new AppException('6004');
    const mimes = files.map((f) => this.validateImageFile(f));

    let medicalRecordId: number | null = null;
    if (body.medical_record_id !== undefined && body.medical_record_id !== null && body.medical_record_id !== '') {
      medicalRecordId = parseBodyId(body.medical_record_id, 'medical_record_id', false) ?? null;
      if (medicalRecordId !== null) {
        const rec = await this.repo.findRecord(medicalRecordId);
        if (!rec) throw notFound();
        this.assertOwnerOrStaff(roleName, userId, rec.patient_id);
      }
    }

    if (testHooksEnabled() && testHooksState.minioFailure) {
      throw new AppException('6007');
    }

    const results: W9AttachmentRecord[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i]!;
      results.push(
        await this.repo.createAttachment({
          userId: targetUserId,
          medicalRecordId,
          questionId: null,
          category: typeof body.category === 'string' && body.category ? body.category : null,
          description: typeof body.description === 'string' && body.description ? body.description : null,
          fileName: this.decodeFileName(f.originalname, `upload_${i}.jpg`),
          fileType: mimes[i]!,
          fileSize: f.buffer.length,
          fileData: f.buffer,
        }),
      );
    }
    return results;
  }

  async listAttachmentsByUser(callerId: number, roleId: number, targetUserIdRaw: string): Promise<W9AttachmentRecord[]> {
    const roleName = await this.roleOf(roleId);
    const targetId = parseParamId(targetUserIdRaw, 'user_id');
    const target = await this.repo.findUser(targetId);
    if (!target) throw notFound();
    this.assertOwnerOrStaff(roleName, callerId, targetId);
    return this.repo.listAttachmentsByUser(targetId);
  }

  async viewAttachment(callerId: number, roleId: number, idRaw: string): Promise<StreamableFile> {
    const roleName = await this.roleOf(roleId);
    const id = parseParamId(idRaw, 'attachment_id');
    const att = await this.repo.findAttachment(id);
    if (!att) throw notFound();
    this.assertOwnerOrStaff(roleName, callerId, Number(att.user_id));
    // Còn dòng tepdinhkem nhưng nội dung đã mất (tệp cũ trên đĩa máy chủ bị dọn): báo không tìm thấy.
    if (att.file_data.length === 0) throw notFound();
    return new StreamableFile(att.file_data, { type: att.file_type });
  }

  async deleteAttachment(callerId: number, roleId: number, idRaw: string): Promise<void> {
    const roleName = await this.roleOf(roleId);
    const id = parseParamId(idRaw, 'attachment_id');
    const att = await this.repo.findAttachment(id);
    if (!att) throw notFound();
    if (roleName !== 'admin' && Number(att.user_id) !== callerId) {
      throw new AppException('3106');
    }
    if (await this.repo.isAttachmentReferenced(id)) {
      throw new AppException('3101');
    }
    await this.repo.deleteAttachment(id);
  }

  // ---- Lesion Photos ----

  async createPhoto(callerId: number, roleId: number, rawBody: unknown): Promise<W9PhotoRecord> {
    const roleName = await this.roleOf(roleId);
    this.assertWriteRole(roleName);
    const body = asObj(rawBody);

    const episodeId = parseBodyId(body.episode_id, 'episode_id', true)!;
    const attachmentId = parseBodyId(body.attachment_id, 'attachment_id', true)!;
    const locationId = parseBodyId(
      body.location_id !== undefined ? body.location_id : body.lesion_location_id,
      'location_id',
      false,
    );

    if (body.milestone === undefined || body.milestone === null) {
      throw new AppException('2001', { field: 'milestone' });
    }
    if (typeof body.milestone !== 'string') throw new AppException('2002', { field: 'milestone' });
    if (!VALID_MILESTONES.has(body.milestone)) throw new AppException('7006', { field: 'milestone' });

    let itchScore: number | null = null;
    if (body.itch_score !== undefined && body.itch_score !== null) {
      if (typeof body.itch_score !== 'string' && typeof body.itch_score !== 'number') {
        throw new AppException('2002', { field: 'itch_score' });
      }
      if (typeof body.itch_score === 'number') throw new AppException('2002', { field: 'itch_score' });
      if (!/^-?\d+$/.test(body.itch_score)) throw new AppException('2003', { field: 'itch_score' });
      const n = Number(body.itch_score);
      if (n < 0 || n > 10) throw new AppException('7007', { field: 'itch_score' });
      itchScore = n;
    }

    let hivesCount: number | null = null;
    if (body.hives_count !== undefined && body.hives_count !== null) {
      if (typeof body.hives_count !== 'string') throw new AppException('2002', { field: 'hives_count' });
      if (!/^-?\d+$/.test(body.hives_count)) throw new AppException('2003', { field: 'hives_count' });
      const n = Number(body.hives_count);
      if (n < 0 || n > 500) throw new AppException('2003', { field: 'hives_count' });
      hivesCount = n;
    }

    const localAuas = parsePhotoScore(body.local_auas, 'local_auas', 100, '2003');
    const painScore = parsePhotoScore(body.pain_score, 'pain_score', 10, '7007');
    const burnScore = parsePhotoScore(body.burn_score, 'burn_score', 10, '7007');

    let annotatedUrl: string | null = null;
    if (body.annotated_url !== undefined && body.annotated_url !== null) {
      if (typeof body.annotated_url !== 'string') throw new AppException('2002', { field: 'annotated_url' });
      if (
        body.annotated_url.length > 500 ||
        !/^https?:\/\/\S+$/i.test(body.annotated_url) ||
        HTML_TAG_RE.test(body.annotated_url)
      ) {
        throw new AppException('2003', { field: 'annotated_url' });
      }
      annotatedUrl = body.annotated_url;
    }

    let takenAt: string | null = null;
    if (body.taken_at !== undefined && body.taken_at !== null) {
      if (typeof body.taken_at !== 'string') throw new AppException('2002', { field: 'taken_at' });
      const parsed = parseLesionTimestamp(body.taken_at);
      if (!DATETIME_RE.test(body.taken_at.trim()) || Number.isNaN(parsed)) {
        throw new AppException('2006', { field: 'taken_at' });
      }
      if (parsed > Date.now() + 60_000) throw new AppException('2003', { field: 'taken_at' });
      takenAt = body.taken_at;
    }

    const ep = await this.repo.findEpisode(episodeId);
    if (!ep) throw notFound();
    this.assertOwnerOrStaff(roleName, callerId, ep.patient_id);
    this.assertOpenRecord(ep.status);

    if (locationId !== undefined) {
      const loc = await this.repo.findLocation(locationId);
      if (!loc) throw notFound();
      if (loc.episode_id !== episodeId) throw new AppException('2003', { field: 'location_id' });
    }

    const att = await this.repo.findAttachment(attachmentId);
    if (!att) throw notFound();
    this.assertOwnerOrStaff(roleName, callerId, Number(att.user_id));

    return this.repo.createPhoto({
      episodeId,
      locationId: locationId ?? null,
      attachmentId,
      fileUrl: att.file_url,
      milestone: body.milestone,
      itchScore,
      painScore,
      burnScore,
      hivesCount,
      localAuas,
      annotatedUrl,
      takenAt,
    });
  }

  async listPhotosByLocation(callerId: number, roleId: number, locationIdRaw: string): Promise<W9PhotoRecord[]> {
    const roleName = await this.roleOf(roleId);
    const locationId = parseParamId(locationIdRaw, 'location_id');
    const loc = await this.repo.findLocation(locationId);
    if (!loc) throw notFound();
    this.assertOwnerOrStaff(roleName, callerId, loc.patient_id);
    return this.repo.listPhotosByLocation(locationId);
  }

  async updatePhotoMilestone(
    callerId: number,
    roleId: number,
    photoIdRaw: string,
    rawBody: unknown,
  ): Promise<W9PhotoRecord> {
    const roleName = await this.roleOf(roleId);
    this.assertWriteRole(roleName);
    const photoId = parseParamId(photoIdRaw, 'photo_id');
    const body = asObj(rawBody);

    const editable = ['milestone', 'itch_score', 'pain_score', 'burn_score', 'hives_count', 'local_auas', 'annotated_url', 'taken_at'];
    if (!editable.some((k) => body[k] !== undefined)) {
      throw new AppException('2001');
    }

    const changes: Partial<{
      milestone: string;
      itch_score: number | null;
      pain_score: number | null;
      burn_score: number | null;
      hives_count: number | null;
      local_auas: number | null;
      annotated_url: string | null;
      taken_at: string | null;
    }> = {};

    if (body.milestone !== undefined) {
      if (body.milestone === null) throw new AppException('2001', { field: 'milestone' });
      if (typeof body.milestone !== 'string') throw new AppException('2002', { field: 'milestone' });
      if (!VALID_MILESTONES.has(body.milestone)) throw new AppException('7006', { field: 'milestone' });
      changes.milestone = body.milestone;
    }
    if (body.itch_score !== undefined) {
      if (body.itch_score === null) {
        changes.itch_score = null;
      } else {
        if (typeof body.itch_score !== 'string') throw new AppException('2002', { field: 'itch_score' });
        if (!/^-?\d+$/.test(body.itch_score)) throw new AppException('2003', { field: 'itch_score' });
        const n = Number(body.itch_score);
        if (n < 0 || n > 10) throw new AppException('7007', { field: 'itch_score' });
        changes.itch_score = n;
      }
    }
    if (body.hives_count !== undefined) {
      if (body.hives_count === null) {
        changes.hives_count = null;
      } else {
        if (typeof body.hives_count !== 'string') throw new AppException('2002', { field: 'hives_count' });
        if (!/^-?\d+$/.test(body.hives_count)) throw new AppException('2003', { field: 'hives_count' });
        const n = Number(body.hives_count);
        if (n < 0 || n > 500) throw new AppException('2003', { field: 'hives_count' });
        changes.hives_count = n;
      }
    }
    if (body.local_auas !== undefined) changes.local_auas = parsePhotoScore(body.local_auas, 'local_auas', 100, '2003');
    for (const field of ['pain_score', 'burn_score'] as const) {
      if (body[field] !== undefined) changes[field] = parsePhotoScore(body[field], field, 10, '7007');
    }
    if (body.annotated_url !== undefined) {
      if (body.annotated_url === null) {
        changes.annotated_url = null;
      } else {
        if (typeof body.annotated_url !== 'string') throw new AppException('2002', { field: 'annotated_url' });
        if (
          body.annotated_url.length > 500 ||
          !/^https?:\/\/\S+$/i.test(body.annotated_url) ||
          HTML_TAG_RE.test(body.annotated_url)
        ) {
          throw new AppException('2003', { field: 'annotated_url' });
        }
        changes.annotated_url = body.annotated_url;
      }
    }
    if (body.taken_at !== undefined) {
      if (body.taken_at === null) {
        changes.taken_at = null;
      } else {
        if (typeof body.taken_at !== 'string') throw new AppException('2002', { field: 'taken_at' });
        const parsed = parseLesionTimestamp(body.taken_at);
        if (!DATETIME_RE.test(body.taken_at.trim()) || Number.isNaN(parsed)) {
          throw new AppException('2006', { field: 'taken_at' });
        }
        if (parsed > Date.now() + 60_000) throw new AppException('2003', { field: 'taken_at' });
        changes.taken_at = body.taken_at;
      }
    }

    const photo = await this.repo.findPhoto(photoId);
    if (!photo) throw notFound();
    const ep = await this.repo.findEpisode(Number(photo.episode_id));
    if (!ep) throw notFound();
    this.assertOwnerOrStaff(roleName, callerId, ep.patient_id);
    this.assertOpenRecord(ep.status);

    const updated = await this.repo.updatePhotoMilestone(photoId, changes);
    if (!updated) throw notFound();
    return updated;
  }

  async deletePhoto(callerId: number, roleId: number, photoIdRaw: string): Promise<void> {
    const roleName = await this.roleOf(roleId);
    this.assertWriteRole(roleName);
    const photoId = parseParamId(photoIdRaw, 'photo_id');
    const photo = await this.repo.findPhoto(photoId);
    if (!photo) throw notFound();
    const ep = await this.repo.findEpisode(Number(photo.episode_id));
    if (!ep) throw notFound();
    this.assertOwnerOrStaff(roleName, callerId, ep.patient_id);
    this.assertOpenRecord(ep.status);
    await this.repo.deletePhoto(photoId);
  }

  // ---- Answer Images ----

  async createAnswerImage(callerId: number, roleId: number, rawBody: unknown): Promise<W9AnswerImageRecord> {
    const roleName = await this.roleOf(roleId);
    this.assertWriteRole(roleName);
    const body = asObj(rawBody);
    const answerId = parseBodyId(body.answer_id, 'answer_id', true)!;
    const attachmentId = parseBodyId(body.attachment_id, 'attachment_id', true)!;
    if (body.option_value !== undefined && body.option_value !== null && body.option_value !== '') {
      if (typeof body.option_value !== 'string') throw new AppException('2002', { field: 'option_value' });
      if (body.option_value.length > 100 || HTML_TAG_RE.test(body.option_value)) {
        throw new AppException('2003', { field: 'option_value' });
      }
    }

    const ans = await this.repo.findAnswerWithRecord(answerId);
    if (!ans) throw notFound();
    this.assertOwnerOrStaff(roleName, callerId, ans.patient_id);
    this.assertOpenRecord(ans.status);

    const att = await this.repo.findAttachment(attachmentId);
    if (!att) throw notFound();
    this.assertOwnerOrStaff(roleName, callerId, Number(att.user_id));

    if (await this.repo.answerImageExists(answerId, attachmentId)) {
      throw new AppException('6006');
    }
    if ((await this.repo.countAnswerImages(answerId)) >= MAX_ANSWER_IMAGES) {
      throw new AppException('6004');
    }

    return this.repo.createAnswerImage(answerId, attachmentId, att.file_url);
  }

  async bulkCreateAnswerImages(
    callerId: number,
    roleId: number,
    rawBody: unknown,
  ): Promise<{ count: string; items: W9AnswerImageRecord[] }> {
    const roleName = await this.roleOf(roleId);
    this.assertWriteRole(roleName);
    const body = asObj(rawBody);
    const answerId = parseBodyId(body.answer_id, 'answer_id', true)!;

    if (body.attachments === undefined || body.attachments === null) {
      throw new AppException('2001', { field: 'attachments' });
    }
    if (!Array.isArray(body.attachments)) {
      throw new AppException('2002', { field: 'attachments' });
    }
    if (body.attachments.length === 0) {
      throw new AppException('2003', { field: 'attachments' });
    }
    if (body.attachments.length > MAX_ANSWER_IMAGES) {
      throw new AppException('6004');
    }

    const attIds: number[] = [];
    const seen = new Set<number>();
    for (const item of body.attachments) {
      if (item === null || typeof item !== 'object' || Array.isArray(item)) {
        throw new AppException('2002', { field: 'attachments' });
      }
      const id = parseBodyId((item as Record<string, unknown>).attachment_id, 'attachment_id', true)!;
      if (seen.has(id)) throw new AppException('2003', { field: 'attachments' });
      seen.add(id);
      attIds.push(id);
    }

    const ans = await this.repo.findAnswerWithRecord(answerId);
    if (!ans) throw notFound();
    this.assertOwnerOrStaff(roleName, callerId, ans.patient_id);
    this.assertOpenRecord(ans.status);

    const existingCount = await this.repo.countAnswerImages(answerId);
    if (existingCount + attIds.length > MAX_ANSWER_IMAGES) {
      throw new AppException('6004');
    }

    const atts: { id: number; url: string }[] = [];
    for (const id of attIds) {
      const att = await this.repo.findAttachment(id);
      if (!att) throw notFound();
      this.assertOwnerOrStaff(roleName, callerId, Number(att.user_id));
      if (await this.repo.answerImageExists(answerId, id)) {
        throw new AppException('6006');
      }
      atts.push({ id, url: att.file_url });
    }

    const created: W9AnswerImageRecord[] = [];
    for (const a of atts) {
      created.push(await this.repo.createAnswerImage(answerId, a.id, a.url));
    }
    return {
      count: String(created.length),
      total: String(created.length),
      created_count: String(created.length),
      linked_count: String(created.length),
      items: created,
    } as { count: string; items: W9AnswerImageRecord[] };
  }

  async listAnswerImages(callerId: number, roleId: number, answerIdRaw: string): Promise<W9AnswerImageRecord[]> {
    const roleName = await this.roleOf(roleId);
    const answerId = parseParamId(answerIdRaw, 'answer_id');
    const ans = await this.repo.findAnswerWithRecord(answerId);
    if (!ans) throw notFound();
    this.assertOwnerOrStaff(roleName, callerId, ans.patient_id);
    return this.repo.listAnswerImages(answerId);
  }

  async deleteAnswerImage(callerId: number, roleId: number, idRaw: string): Promise<void> {
    const roleName = await this.roleOf(roleId);
    this.assertWriteRole(roleName);
    const id = parseParamId(idRaw, 'id');
    const link = await this.repo.findAnswerImage(id);
    if (!link) throw notFound();
    const ans = await this.repo.findAnswerWithRecord(Number(link.answer_id));
    if (!ans) throw notFound();
    this.assertOwnerOrStaff(roleName, callerId, ans.patient_id);
    this.assertOpenRecord(ans.status);
    await this.repo.deleteAnswerImage(id);
  }

  // ---- UAS7 Scores ----

  async checkEligibility(
    callerId: number,
    roleId: number,
    patientIdQuery?: string,
    clinicalOnly = false,
  ): Promise<{ eligible: string; medical_record_id: string | null }> {
    const roleName = await this.roleOf(roleId);
    if (roleName !== 'benh_nhan') throw new AppException('3104');
    if (patientIdQuery !== undefined && patientIdQuery.trim() !== '') {
      const qId = parseParamId(patientIdQuery, 'patient_id');
      if (qId !== callerId) throw new AppException('3106');
    }
    const active = await this.repo.findActiveRecordForPatient(callerId, clinicalOnly);
    if (!active) {
      return { eligible: 'false', medical_record_id: null };
    }
    return { eligible: 'true', medical_record_id: String(active.medical_record_id) };
  }

  async createUas7(callerId: number, roleId: number, rawBody: unknown): Promise<W9Uas7Record> {
    const roleName = await this.roleOf(roleId);
    if (roleName !== 'benh_nhan') throw new AppException('3104');
    const body = asObj(rawBody);

    const medicalRecordId = parseBodyId(body.medical_record_id, 'medical_record_id', true)!;
    if (body.score_date === undefined || body.score_date === null || body.score_date === '') {
      throw new AppException('5005', { field: 'score_date' });
    }
    if (typeof body.score_date !== 'string') throw new AppException('2002', { field: 'score_date' });
    if (!isValidIsoDate(body.score_date)) throw new AppException('2006', { field: 'score_date' });
    const today = vietnamDate();
    if (body.score_date > today) throw new AppException('2003', { field: 'score_date' });

    const iss7 = parseScore03(body.iss7, 'iss7', '5003');
    const hss7 = parseScore03(body.hss7, 'hss7', '5004');

    let note: string | null = null;
    if (body.note !== undefined && body.note !== null) {
      if (typeof body.note !== 'string') throw new AppException('2002', { field: 'note' });
      if (body.note.length > 500 || HTML_TAG_RE.test(body.note)) {
        throw new AppException('2003', { field: 'note' });
      }
      note = body.note;
    }

    const clinicalOnly = body.record_source === 'clinical';
    let rec = await this.repo.findRecord(medicalRecordId, clinicalOnly);
    if (!clinicalOnly && rec && !rec.clinical && (rec.patient_id !== callerId || rec.status !== 'in_progress')) {
      const clinicalRecord = await this.repo.findRecord(medicalRecordId, true);
      if (clinicalRecord?.patient_id === callerId && clinicalRecord.status === 'in_progress') {
        rec = clinicalRecord;
      }
    }
    if (!rec) throw notFound();
    if (rec.patient_id !== callerId) throw new AppException('3106');
    if (rec.status === 'pending' || rec.status === 'draft') {
      throw new AppException('5001');
    }
    if (rec.status === 'completed' || rec.status === 'cancelled') {
      throw new AppException('4003');
    }

    const created = await this.repo.createUas7({
      patientId: callerId,
      medicalRecordId,
      clinical: rec.clinical,
      scoreDate: body.score_date,
      iss7,
      hss7,
      note,
    });
    if (!created) throw new AppException('5002');
    return created;
  }

  async listUas7ByPatient(callerId: number, roleId: number, patientIdRaw: string): Promise<W9Uas7Record[]> {
    const roleName = await this.roleOf(roleId);
    const patientId = parseParamId(patientIdRaw, 'patient_id');
    const target = await this.repo.findUser(patientId);
    if (!target) throw notFound();
    this.assertOwnerOrStaff(roleName, callerId, patientId);
    return this.repo.listUas7ByPatient(patientId);
  }

  async getUas7Week(
    callerId: number,
    roleId: number,
    patientIdRaw: string,
    startDateRaw?: string,
  ): Promise<{
    patient_id: string;
    start_date: string;
    end_date: string;
    week_score: string;
    severity_label: string;
    completed_days: string;
    daily_scores: W9Uas7Record[];
    scores: W9Uas7Record[];
    items: W9Uas7Record[];
  }> {
    const roleName = await this.roleOf(roleId);
    const patientId = parseParamId(patientIdRaw, 'patient_id');
    const target = await this.repo.findUser(patientId);
    if (!target) throw notFound();
    this.assertOwnerOrStaff(roleName, callerId, patientId);

    const today = vietnamDate();
    let startDate: string;
    let endDate: string;
    if (startDateRaw !== undefined && startDateRaw.trim() !== '') {
      if (!isValidIsoDate(startDateRaw.trim())) throw new AppException('2006', { field: 'start_date' });
      if (startDateRaw.trim() > today) throw new AppException('2003', { field: 'start_date' });
      startDate = startDateRaw.trim();
      const d = new Date(`${startDate}T00:00:00.000Z`);
      d.setUTCDate(d.getUTCDate() + 6);
      endDate = d.toISOString().slice(0, 10);
    } else {
      endDate = today;
      const d = new Date(`${today}T00:00:00.000Z`);
      d.setUTCDate(d.getUTCDate() - 6);
      startDate = d.toISOString().slice(0, 10);
    }

    const daily = await this.repo.listUas7InRange(patientId, startDate, endDate);
    const weekScore = daily.reduce((sum, item) => sum + Number(item.total_score), 0);
    return {
      patient_id: String(patientId),
      start_date: startDate,
      end_date: endDate,
      week_score: String(weekScore),
      severity_label: severityLabel(weekScore),
      completed_days: String(daily.length),
      daily_scores: daily,
      scores: daily,
      items: daily,
    };
  }
}
