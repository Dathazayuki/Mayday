import { Injectable } from '@nestjs/common';
import { AppException, notFound } from '../common/app.exception.js';
import { MAX_ID } from '../common/id.js';
import { Paginated } from '../common/paginated.js';
import { RolesRepository } from '../roles/roles.repository.js';
import {
  LegacyW6Repository,
  type W6Answer,
  type W6MedicalRecord,
  type W6ScreeningQuestion,
} from './legacy-w6.repository.js';

const VALID_STATUSES = new Set(['draft', 'pending', 'in_progress', 'completed', 'cancelled']);
const TEMPLATE_CODE_RE = /^[A-Za-z0-9_-]{1,50}$/;
const HTML_TAG_RE = /<[a-zA-Z!/][^>]*>/;
const MAX_ANSWER_TEXT = 2000;
const MAX_INSTRUCTIONS = 5000;

interface Caller {
  userId: number;
  roleName: string;
}

function asObj(body: unknown): Record<string, unknown> {
  if (body === undefined || body === null) return {};
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw new AppException('2007');
  }
  return body as Record<string, unknown>;
}

function parsePositiveIdParam(raw: string, field = 'id'): number {
  if (/^-?\d+$/.test(raw)) {
    const n = Number(raw);
    if (n < 1 || n > MAX_ID) throw new AppException('2003', { field });
    return n;
  }
  throw new AppException('2002', { field });
}

function parseOptionalPageInt(raw: string | undefined, fallback: number, max: number, field: string): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  if (!/^-?\d+$/.test(raw)) throw new AppException('2002', { field });
  const n = Number(raw);
  if (n < 1 || n > max) throw new AppException('2003', { field });
  return n;
}

function parseOptionalIdQuery(raw: string | undefined, field: string): number | undefined {
  if (raw === undefined || raw.trim() === '') return undefined;
  if (!/^-?\d+$/.test(raw)) throw new AppException('2002', { field });
  const n = Number(raw);
  if (n < 1 || n > MAX_ID) throw new AppException('2003', { field });
  return n;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

@Injectable()
export class LegacyW6Service {
  constructor(
    private readonly repo: LegacyW6Repository,
    private readonly roles: RolesRepository,
  ) {}

  private async resolveCaller(userId: number, roleId: number): Promise<Caller> {
    const role = await this.roles.findById(roleId);
    return { userId, roleName: role?.name ?? '' };
  }

  private isStaff(roleName: string): boolean {
    return roleName === 'bac_si' || roleName === 'dieu_duong' || roleName === 'admin' || roleName === 'ky_thuat_vien';
  }

  // ---- Screening ----

  async getClassifyQuestions(): Promise<W6ScreeningQuestion[]> {
    return this.repo.listScreeningQuestions();
  }

  async classify(rawBody: unknown): Promise<{ template_id: string; template_name: string }> {
    const body = asObj(rawBody);
    if (body.answers === undefined || body.answers === null) {
      throw new AppException('2001', { field: 'answers' });
    }
    if (!Array.isArray(body.answers)) {
      throw new AppException('2002', { field: 'answers' });
    }
    if (body.answers.length === 0) {
      throw new AppException('4007');
    }
    if (body.answers.length > 50) {
      throw new AppException('2003', { field: 'answers' });
    }

    const questions = await this.repo.listScreeningQuestions();
    const qMap = new Map(questions.map((q) => [q.question_id, q]));
    const seen = new Set<string>();
    const pairs: [string, string][] = [];

    for (const item of body.answers) {
      if (!isPlainObject(item)) throw new AppException('2002', { field: 'answers' });
      const qid = item.question_id;
      const optVal = item.option_value;
      if (qid === undefined || qid === null || qid === '') {
        throw new AppException('2001', { field: 'question_id' });
      }
      if (optVal === undefined || optVal === null || optVal === '') {
        throw new AppException('2001', { field: 'option_value' });
      }
      if (typeof qid !== 'string' || typeof optVal !== 'string') {
        throw new AppException('2002', { field: 'answers' });
      }
      if (seen.has(qid)) throw new AppException('2003', { field: 'question_id' });
      seen.add(qid);

      const q = qMap.get(qid);
      if (!q) throw notFound();
      const validOpt = q.options.some((o) => o.option_value === optVal);
      if (!validOpt) throw notFound();
      pairs.push([qid, optVal]);
    }

    for (const q of questions) {
      if (q.is_required && !seen.has(q.question_id)) {
        throw new AppException('4006');
      }
    }

    pairs.sort((a, b) => a[0].localeCompare(b[0]));
    const matchKey = pairs.map(([k, v]) => `${k}=${v}`).join('&');
    const matched = await this.repo.findRuleTemplate(matchKey);
    if (!matched) throw notFound();
    return matched;
  }

  // ---- Create Medical Record ----

  async createRecord(
    callerUserId: number,
    callerRoleId: number,
    rawBody: unknown,
  ): Promise<W6MedicalRecord> {
    const caller = await this.resolveCaller(callerUserId, callerRoleId);
    if (caller.roleName === 'admin') {
      throw new AppException('3101');
    }

    const body = asObj(rawBody);
    const templateId = body.template_id;
    if (templateId === undefined || templateId === null || templateId === '') {
      throw new AppException('2001', { field: 'template_id' });
    }
    if (typeof templateId !== 'string') {
      throw new AppException('2002', { field: 'template_id' });
    }
    if (!TEMPLATE_CODE_RE.test(templateId)) {
      throw new AppException('2003', { field: 'template_id' });
    }

    let patientId: number;
    let status: string;
    let assignedDoctorId: number | null = null;

    if (caller.roleName === 'benh_nhan') {
      if (body.patient_id !== undefined && body.patient_id !== null) {
        if (typeof body.patient_id !== 'number' || !Number.isInteger(body.patient_id)) {
          throw new AppException('2002', { field: 'patient_id' });
        }
      }
      patientId = caller.userId;
      status = 'pending';
    } else if (caller.roleName === 'bac_si' || caller.roleName === 'dieu_duong') {
      const pid = body.patient_id;
      if (pid === undefined || pid === null || pid === '') {
        throw new AppException('2001', { field: 'patient_id' });
      }
      if (typeof pid !== 'number' || !Number.isInteger(pid)) {
        throw new AppException('2002', { field: 'patient_id' });
      }
      if (pid < 1 || pid > MAX_ID) {
        throw new AppException('2003', { field: 'patient_id' });
      }
      const patientUser = await this.repo.getUserRole(pid);
      if (!patientUser) throw notFound();
      if (patientUser.role_name !== 'benh_nhan') {
        throw new AppException('2003', { field: 'patient_id' });
      }
      patientId = pid;
      if (caller.roleName === 'bac_si') {
        status = 'in_progress';
        assignedDoctorId = caller.userId;
      } else {
        status = 'pending';
      }
    } else {
      throw new AppException('3101');
    }

    const tpl = await this.repo.getTemplate(templateId);
    if (!tpl || tpl.is_active !== '1') throw notFound();

    const parsedAnswers = await this.validateAnswers(body.answers, templateId, false, false);
    return this.repo.createRecordWithAnswers({
      patientId,
      templateId,
      status,
      assignedDoctorId,
      createdBy: caller.userId,
      answers: parsedAnswers,
    });
  }

  private async validateAnswers(
    rawAnswers: unknown,
    templateId: string,
    requireNonEmpty: boolean,
    allowDuplicates = false,
  ): Promise<
    {
      question_id: string;
      question_option_id: number | null;
      answer_text: string | null;
      answer_value: unknown;
    }[]
  > {
    if (rawAnswers === undefined || rawAnswers === null) {
      if (requireNonEmpty) throw new AppException('2001', { field: 'answers' });
      return [];
    }
    if (!Array.isArray(rawAnswers)) {
      throw new AppException('2002', { field: 'answers' });
    }
    if (requireNonEmpty && rawAnswers.length === 0) {
      throw new AppException('4007');
    }
    if (rawAnswers.length > 200) {
      throw new AppException('2003', { field: 'answers' });
    }

    const seen = new Set<string>();
    const out: {
      question_id: string;
      question_option_id: number | null;
      answer_text: string | null;
      answer_value: unknown;
    }[] = [];

    for (const item of rawAnswers) {
      if (!isPlainObject(item)) throw new AppException('2002', { field: 'answers' });
      const qid = item.question_id;
      if (qid === undefined || qid === null || qid === '') {
        throw new AppException('2001', { field: 'question_id' });
      }
      if (typeof qid !== 'string') {
        throw new AppException('2002', { field: 'question_id' });
      }
      if (!allowDuplicates && seen.has(qid)) throw new AppException('2003', { field: 'question_id' });
      seen.add(qid);

      const rawOpt = item.question_option_id !== undefined ? item.question_option_id : item.option_id;
      const rawText = item.answer_text;
      const rawVal = item.answer_value;

      const hasOpt = rawOpt !== undefined && rawOpt !== null;
      const hasText = rawText !== undefined && rawText !== null && rawText !== '';
      const hasVal = rawVal !== undefined && rawVal !== null;

      if (!hasOpt && !hasText && !hasVal) {
        if (rawText !== undefined && rawText !== null && typeof rawText !== 'string') {
          throw new AppException('2002', { field: 'answer_text' });
        }
        throw new AppException('2001', { field: 'answers' });
      }

      let optId: number | null = null;
      if (hasOpt) {
        if (typeof rawOpt !== 'number' || !Number.isInteger(rawOpt)) {
          throw new AppException('2002', { field: 'question_option_id' });
        }
        if (rawOpt < 1 || rawOpt > MAX_ID) {
          throw new AppException('2003', { field: 'question_option_id' });
        }
        optId = rawOpt;
      }

      let answerText: string | null = null;
      if (rawText !== undefined && rawText !== null) {
        if (typeof rawText !== 'string') {
          throw new AppException('2002', { field: 'answer_text' });
        }
        if (rawText.length > MAX_ANSWER_TEXT || HTML_TAG_RE.test(rawText)) {
          throw new AppException('2003', { field: 'answer_text' });
        }
        answerText = rawText;
      }

      let answerValue: unknown = null;
      if (hasVal) {
        if (!isPlainObject(rawVal)) {
          throw new AppException('2002', { field: 'answer_value' });
        }
        answerValue = rawVal;
      }

      const qInfo = await this.repo.getQuestionInfo(qid);
      if (!qInfo || qInfo.code_template !== templateId) {
        throw notFound();
      }
      if (optId !== null) {
        const optInfo = await this.repo.getOptionInfo(optId);
        if (!optInfo || optInfo.question_id !== qid) {
          throw notFound();
        }
      }

      out.push({
        question_id: qid,
        question_option_id: optId,
        answer_text: answerText,
        answer_value: answerValue,
      });
    }

    return out;
  }

  // ---- List & Read ----

  async listRecords(
    callerUserId: number,
    callerRoleId: number,
    query: { page?: string; limit?: string; status?: string; patient_id?: string },
  ): Promise<Paginated<W6MedicalRecord>> {
    const caller = await this.resolveCaller(callerUserId, callerRoleId);
    const page = parseOptionalPageInt(query.page, 1, 2_147_483_647, 'page');
    const limit = parseOptionalPageInt(query.limit, 20, 100, 'limit');
    let status: string | undefined;
    if (query.status !== undefined && query.status.trim() !== '') {
      if (!VALID_STATUSES.has(query.status)) throw new AppException('4009');
      status = query.status;
    }
    const patientId = parseOptionalIdQuery(query.patient_id, 'patient_id');

    if (caller.roleName === 'benh_nhan' || !this.isStaff(caller.roleName)) {
      throw new AppException('3101');
    }

    const res = await this.repo.listRecords({
      patientId,
      status,
      skip: (page - 1) * limit,
      take: limit,
    });
    return new Paginated(res.items, res.total);
  }

  async getRecord(callerUserId: number, callerRoleId: number, idRaw: string): Promise<W6MedicalRecord> {
    const caller = await this.resolveCaller(callerUserId, callerRoleId);
    const id = parsePositiveIdParam(idRaw);
    const rec = await this.repo.findRecord(id);
    if (!rec) throw notFound();
    if (caller.roleName === 'benh_nhan' && rec.patient_id !== caller.userId) {
      throw new AppException('3106');
    }
    return rec;
  }

  async getSummary(
    callerUserId: number,
    callerRoleId: number,
    idRaw: string,
  ): Promise<{ medical_record_id: number; status: string; patient_name: string; created_at: string }> {
    const rec = await this.getRecord(callerUserId, callerRoleId, idRaw);
    const patient = await this.repo.getUserRole(rec.patient_id);
    return {
      medical_record_id: rec.medical_record_id,
      status: rec.status,
      patient_name: patient?.full_name ?? '',
      created_at: rec.created_at,
    };
  }

  async acceptRecord(callerUserId: number, callerRoleId: number, idRaw: string): Promise<W6MedicalRecord> {
    const caller = await this.resolveCaller(callerUserId, callerRoleId);
    const id = parsePositiveIdParam(idRaw);
    if (caller.roleName !== 'bac_si') throw new AppException('3103');
    const existing = await this.repo.findRecord(id);
    if (!existing) throw notFound();
    if (existing.status !== 'pending') {
      if (existing.status === 'in_progress') throw new AppException('4005');
      throw new AppException('4004');
    }
    const updated = await this.repo.acceptRecord(id, caller.userId);
    if (!updated) throw new AppException('4005');
    return updated;
  }

  // ---- Week 7: Answers, Update, Status, History, Delete ----

  async getAnswers(callerUserId: number, callerRoleId: number, idRaw: string): Promise<W6Answer[]> {
    const rec = await this.getRecord(callerUserId, callerRoleId, idRaw);
    return this.repo.listAnswers(rec.medical_record_id);
  }

  async saveAnswers(
    callerUserId: number,
    callerRoleId: number,
    idRaw: string,
    rawBody: unknown,
  ): Promise<{ count: number }> {
    const caller = await this.resolveCaller(callerUserId, callerRoleId);
    const id = parsePositiveIdParam(idRaw);
    const body = asObj(rawBody);
    const rec = await this.repo.findRecord(id);
    if (!rec) throw notFound();

    if (caller.roleName === 'admin') throw new AppException('3101');
    if (caller.roleName === 'benh_nhan' && rec.patient_id !== caller.userId) {
      throw new AppException('3106');
    }
    if (
      caller.roleName === 'bac_si' &&
      rec.assigned_doctor_id !== null &&
      rec.assigned_doctor_id !== caller.userId
    ) {
      throw new AppException('3105');
    }
    if (rec.status === 'completed' || rec.status === 'cancelled') {
      throw new AppException('4003');
    }

    const parsed = await this.validateAnswers(body.answers, rec.template_id, true, false);
    const count = await this.repo.upsertAnswers(rec.medical_record_id, caller.userId, parsed);
    return { count };
  }

  async updateRecord(
    callerUserId: number,
    callerRoleId: number,
    idRaw: string,
    rawBody: unknown,
  ): Promise<W6MedicalRecord> {
    const caller = await this.resolveCaller(callerUserId, callerRoleId);
    const id = parsePositiveIdParam(idRaw);
    const body = asObj(rawBody);

    if (caller.roleName !== 'bac_si') throw new AppException('3103');
    const rec = await this.repo.findRecord(id);
    if (!rec) throw notFound();
    if (rec.assigned_doctor_id !== null && rec.assigned_doctor_id !== caller.userId) {
      throw new AppException('3105');
    }
    if (rec.status === 'completed' || rec.status === 'cancelled') {
      throw new AppException('4003');
    }

    const hasStatus = body.status !== undefined;
    const hasInstructions = body.instructions !== undefined;
    if (!hasStatus && !hasInstructions) {
      throw new AppException('2001');
    }

    let nextStatus: string | undefined;
    if (hasStatus) {
      if (typeof body.status !== 'string') throw new AppException('2002', { field: 'status' });
      if (body.status !== 'completed' && body.status !== 'cancelled') {
        throw new AppException('4009');
      }
      if (body.status === 'completed' && rec.status === 'pending') {
        throw new AppException('4004');
      }
      nextStatus = body.status;
    }

    let nextInstructions: string | null | undefined;
    if (hasInstructions) {
      if (body.instructions === null) {
        nextInstructions = null;
      } else if (typeof body.instructions !== 'string') {
        throw new AppException('2002', { field: 'instructions' });
      } else {
        if (body.instructions.length > MAX_INSTRUCTIONS || HTML_TAG_RE.test(body.instructions)) {
          throw new AppException('2003', { field: 'instructions' });
        }
        nextInstructions = body.instructions;
      }
    }

    const updated = await this.repo.updateRecord(rec.medical_record_id, {
      status: nextStatus,
      instructions: nextInstructions,
      assigned_doctor_id: rec.assigned_doctor_id ?? caller.userId,
    });
    if (!updated) throw notFound();
    return updated;
  }

  async updateStatus(
    callerUserId: number,
    callerRoleId: number,
    idRaw: string,
    rawBody: unknown,
  ): Promise<W6MedicalRecord> {
    const caller = await this.resolveCaller(callerUserId, callerRoleId);
    const id = parsePositiveIdParam(idRaw);
    const body = asObj(rawBody);
    const status = body.status;
    if (status === undefined || status === null || status === '') {
      throw new AppException('2001', { field: 'status' });
    }
    if (typeof status !== 'string') {
      throw new AppException('2002', { field: 'status' });
    }
    if (status !== 'cancelled') {
      throw new AppException('4009');
    }

    const rec = await this.repo.findRecord(id);
    if (!rec) throw notFound();

    if (rec.status === 'completed' || rec.status === 'cancelled') {
      throw new AppException('4003');
    }

    if (caller.roleName === 'benh_nhan') {
      if (rec.patient_id !== caller.userId) throw new AppException('3106');
      if (rec.status !== 'pending' && rec.status !== 'draft') throw new AppException('4004');
    } else if (caller.roleName === 'bac_si') {
      if (rec.assigned_doctor_id !== null && rec.assigned_doctor_id !== caller.userId) {
        throw new AppException('3105');
      }
    } else if (caller.roleName === 'admin') {
      // allowed
    } else {
      throw new AppException('3101');
    }

    const updated = await this.repo.updateRecord(rec.medical_record_id, { status });
    if (!updated) throw notFound();
    return updated;
  }

  async getPatientHistory(
    callerUserId: number,
    callerRoleId: number,
    patientIdRaw: string,
  ): Promise<W6MedicalRecord[]> {
    const caller = await this.resolveCaller(callerUserId, callerRoleId);
    const patientId = parsePositiveIdParam(patientIdRaw, 'patient_id');
    const target = await this.repo.getUserRole(patientId);
    if (!target || target.role_name !== 'benh_nhan') throw notFound();
    if (caller.roleName === 'benh_nhan' && caller.userId !== patientId) {
      throw new AppException('3106');
    }
    return this.repo.listByPatient(patientId);
  }

  async deleteRecord(callerUserId: number, callerRoleId: number, idRaw: string): Promise<void> {
    const caller = await this.resolveCaller(callerUserId, callerRoleId);
    const id = parsePositiveIdParam(idRaw);
    const rec = await this.repo.findRecord(id);
    if (!rec) throw notFound();
    if (caller.roleName !== 'admin') throw new AppException('3101');
    await this.repo.deleteRecord(id);
  }
}
