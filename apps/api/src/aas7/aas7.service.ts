import {
  AAS7_ONSET_MAX_LENGTH,
  AAS7_SCORE_MAX,
  AAS7_SCORE_MIN,
  aas7SeverityLabel,
  vietnamDate,
  type Aas7EligibilityData,
  type Aas7ScoreData,
  type Aas7WeekData,
} from '@drmayday/shared';
import { Injectable } from '@nestjs/common';
import { AppException, notFound } from '../common/app.exception.js';
import { MAX_ID } from '../common/id.js';
import { RolesRepository } from '../roles/roles.repository.js';
import { Aas7Repository } from './aas7.repository.js';

const HTML_TAG_RE = /<[a-zA-Z!/][^>]*>/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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

function parseBodyId(raw: unknown, field: string): number {
  if (raw === undefined || raw === null || raw === '') throw new AppException('2001', { field });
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

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m! - 1 && dt.getUTCDate() === d;
}

function parseScore03(value: unknown, field: string): number {
  if (value === undefined || value === null || value === '') {
    throw new AppException('2001', { field });
  }
  if (typeof value === 'number') {
    if (!Number.isInteger(value)) throw new AppException('2002', { field });
    if (value < AAS7_SCORE_MIN || value > AAS7_SCORE_MAX) {
      throw new AppException('2003', { field });
    }
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^-?\d+$/.test(trimmed)) throw new AppException('2003', { field });
    const n = Number(trimmed);
    if (n < AAS7_SCORE_MIN || n > AAS7_SCORE_MAX) {
      throw new AppException('2003', { field });
    }
    return n;
  }
  throw new AppException('2002', { field });
}

@Injectable()
export class Aas7Service {
  constructor(
    private readonly repo: Aas7Repository,
    private readonly roles: RolesRepository,
  ) {}

  private async roleOf(roleId: number): Promise<string> {
    const role = await this.roles.findById(roleId);
    return role?.name ?? '';
  }

  private assertOwnerOrStaff(roleName: string, callerId: number, ownerId: number): void {
    if (roleName === 'benh_nhan' && callerId !== ownerId) {
      throw new AppException('3106');
    }
  }

  async checkEligibility(
    callerId: number,
    roleId: number,
    patientIdQuery?: string,
  ): Promise<Aas7EligibilityData> {
    const roleName = await this.roleOf(roleId);
    if (roleName !== 'benh_nhan') throw new AppException('3104');
    if (patientIdQuery !== undefined && patientIdQuery.trim() !== '') {
      const qId = parseParamId(patientIdQuery, 'patient_id');
      if (qId !== callerId) throw new AppException('3106');
    }
    const active = await this.repo.findActiveRecordForPatient(callerId);
    if (!active) {
      return { eligible: 'false', medical_record_id: null };
    }
    return { eligible: 'true', medical_record_id: String(active.medical_record_id) };
  }

  async createAas7(callerId: number, roleId: number, rawBody: unknown): Promise<Aas7ScoreData> {
    const roleName = await this.roleOf(roleId);
    if (roleName !== 'benh_nhan') throw new AppException('3104');
    const body = asObj(rawBody);

    const medicalRecordId = parseBodyId(body.medical_record_id, 'medical_record_id');
    if (body.score_date === undefined || body.score_date === null || body.score_date === '') {
      throw new AppException('5005', { field: 'score_date' });
    }
    if (typeof body.score_date !== 'string') throw new AppException('2002', { field: 'score_date' });
    if (!isValidIsoDate(body.score_date)) throw new AppException('2006', { field: 'score_date' });
    if (body.score_date > vietnamDate()) throw new AppException('2003', { field: 'score_date' });

    if (body.has_swelling === undefined || body.has_swelling === null) {
      throw new AppException('2001', { field: 'has_swelling' });
    }
    if (typeof body.has_swelling !== 'boolean') {
      throw new AppException('2002', { field: 'has_swelling' });
    }
    const hasSwelling = body.has_swelling;

    let onsetTime: string | null = null;
    let discomfortScore: number | null = null;
    let activityImpactScore: number | null = null;
    let appearanceImpactScore: number | null = null;
    let overallSeverityScore: number | null = null;

    if (hasSwelling) {
      if (body.onset_time !== undefined && body.onset_time !== null) {
        if (typeof body.onset_time !== 'string') {
          throw new AppException('2002', { field: 'onset_time' });
        }
        const trimmed = body.onset_time.trim();
        if (trimmed.length > AAS7_ONSET_MAX_LENGTH || HTML_TAG_RE.test(trimmed)) {
          throw new AppException('2003', { field: 'onset_time' });
        }
        onsetTime = trimmed === '' ? null : trimmed;
      }
      discomfortScore = parseScore03(body.discomfort_score, 'discomfort_score');
      activityImpactScore = parseScore03(body.activity_impact_score, 'activity_impact_score');
      appearanceImpactScore = parseScore03(body.appearance_impact_score, 'appearance_impact_score');
      overallSeverityScore = parseScore03(body.overall_severity_score, 'overall_severity_score');
    }

    const rec = await this.repo.findRecord(medicalRecordId);
    if (!rec) throw notFound();
    if (rec.patient_id !== callerId) throw new AppException('3106');
    if (rec.status === 'pending' || rec.status === 'draft') {
      throw new AppException('5001');
    }
    if (rec.status === 'completed' || rec.status === 'cancelled') {
      throw new AppException('4003');
    }

    const created = await this.repo.createAas7({
      patientId: callerId,
      medicalRecordId,
      loaiBenhAn: rec.loai_benh_an,
      scoreDate: body.score_date,
      hasSwelling,
      onsetTime,
      discomfortScore,
      activityImpactScore,
      appearanceImpactScore,
      overallSeverityScore,
    });
    if (!created) throw new AppException('5002');
    return created;
  }

  async listAas7ByPatient(
    callerId: number,
    roleId: number,
    patientIdRaw: string,
  ): Promise<Aas7ScoreData[]> {
    const roleName = await this.roleOf(roleId);
    const patientId = parseParamId(patientIdRaw, 'patient_id');
    const target = await this.repo.findUser(patientId);
    if (!target) throw notFound();
    this.assertOwnerOrStaff(roleName, callerId, patientId);
    return this.repo.listAas7ByPatient(patientId);
  }

  async getAas7Week(
    callerId: number,
    roleId: number,
    patientIdRaw: string,
    startDateRaw?: string,
  ): Promise<Aas7WeekData> {
    const roleName = await this.roleOf(roleId);
    const patientId = parseParamId(patientIdRaw, 'patient_id');
    const target = await this.repo.findUser(patientId);
    if (!target) throw notFound();
    this.assertOwnerOrStaff(roleName, callerId, patientId);

    const today = vietnamDate();
    let startDate: string;
    let endDate: string;
    if (startDateRaw !== undefined && startDateRaw.trim() !== '') {
      const trimmed = startDateRaw.trim();
      if (!isValidIsoDate(trimmed)) throw new AppException('2006', { field: 'start_date' });
      if (trimmed > today) throw new AppException('2003', { field: 'start_date' });
      startDate = trimmed;
      const d = new Date(`${startDate}T00:00:00.000Z`);
      d.setUTCDate(d.getUTCDate() + 6);
      endDate = d.toISOString().slice(0, 10);
    } else {
      endDate = today;
      const d = new Date(`${today}T00:00:00.000Z`);
      d.setUTCDate(d.getUTCDate() - 6);
      startDate = d.toISOString().slice(0, 10);
    }

    const daily = await this.repo.listAas7InRange(patientId, startDate, endDate);
    const weekScore = daily.reduce((sum, item) => sum + Number(item.daily_score), 0);
    const swellingDays = daily.filter((item) => item.has_swelling).length;

    return {
      patient_id: String(patientId),
      start_date: startDate,
      end_date: endDate,
      week_score: String(weekScore),
      severity_label: aas7SeverityLabel(weekScore),
      completed_days: String(daily.length),
      swelling_days: String(swellingDays),
      daily_scores: daily,
    };
  }
}
