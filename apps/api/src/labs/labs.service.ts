import { Injectable } from '@nestjs/common';
import type { LabRequestData, LabResultRequestData } from '@drmayday/shared';
import { AppException } from '../common/app.exception.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PATIENT_ROLE_NAME } from '../roles/role-names.js';
import { RolesRepository } from '../roles/roles.repository.js';
import { LabsRepository } from './labs.repository.js';

function parsePositiveId(raw: unknown, field: string): number {
  if (raw === undefined || raw === null || raw === '') {
    throw new AppException('2001', { field });
  }
  const str = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  if (!/^\d+$/.test(str)) throw new AppException('2003', { field });
  const id = Number(str);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppException('2003', { field });
  return id;
}

@Injectable()
export class LabsService {
  constructor(
    private readonly repo: LabsRepository,
    private readonly roles: RolesRepository,
    private readonly notifications: NotificationsService,
  ) {}

  async createRequest(userId: number, roleId: number, body: unknown): Promise<LabRequestData> {
    const obj =
      body !== null && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};

    const recordId = parsePositiveId(obj.medical_record_id, 'medical_record_id');
    const rawItems = obj.items;
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      throw new AppException('8101', { field: 'items' });
    }

    const items: { test_name: string; description?: string }[] = [];
    for (const rawItem of rawItems) {
      if (rawItem === null || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
        throw new AppException('8102', { field: 'test_name' });
      }
      const itemObj = rawItem as Record<string, unknown>;
      const testName = typeof itemObj.test_name === 'string' ? itemObj.test_name.trim() : '';
      if (!testName) throw new AppException('8102', { field: 'test_name' });
      items.push({
        test_name: testName,
        description: typeof itemObj.description === 'string' ? itemObj.description : undefined,
      });
    }

    const role = await this.roles.findById(roleId);
    if (role?.name === PATIENT_ROLE_NAME) throw new AppException('3101');

    const record = await this.repo.findMedicalRecord(recordId);
    if (!record) throw new AppException('4001');

    const note = typeof obj.note === 'string' && obj.note.trim() ? obj.note.trim() : null;
    const created = await this.repo.createRequest({
      medicalRecordId: recordId,
      requestedBy: userId,
      note,
      items,
    });

    await this.notifications.notify({
      userId: record.patientId,
      title: 'Chỉ định xét nghiệm mới',
      body: `Bác sĩ đã chỉ định ${items.length} xét nghiệm cho bệnh án #${recordId}.`,
      type: 'lab_request',
      referenceId: String(recordId),
    });

    return created;
  }

  async getResults(
    userId: number,
    roleId: number,
    recordIdRaw: string,
  ): Promise<LabResultRequestData[]> {
    const recordId = parsePositiveId(recordIdRaw, 'record_id');
    const record = await this.repo.findMedicalRecord(recordId);
    if (!record) throw new AppException('4001');

    const role = await this.roles.findById(roleId);
    if (role?.name === PATIENT_ROLE_NAME && record.patientId !== userId) {
      throw new AppException('3106');
    }

    return this.repo.listResultsByRecord(recordId);
  }

  async submitResult(
    userId: number,
    roleId: number,
    itemIdRaw: string,
    body: unknown,
  ): Promise<{ saved: true }> {
    const role = await this.roles.findById(roleId);
    if (role?.name === PATIENT_ROLE_NAME) throw new AppException('3101');

    const itemId = parsePositiveId(itemIdRaw, 'item_id');
    const obj =
      body !== null && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const resultValue =
      typeof obj.result_value === 'string' ? obj.result_value.trim() : '';
    if (!resultValue) throw new AppException('2001', { field: 'result_value' });
    const resultNote =
      typeof obj.result_note === 'string' && obj.result_note.trim() ? obj.result_note.trim() : null;

    const updated = await this.repo.upsertItemResult({
      itemId,
      concludedBy: userId,
      resultValue,
      resultNote,
    });
    if (!updated) throw new AppException('8103');

    const record = await this.repo.findMedicalRecord(updated.recordId);
    if (record) {
      await this.notifications.notify({
        userId: record.patientId,
        title: 'Đã có kết quả xét nghiệm',
        body: `Kết quả xét nghiệm cho bệnh án #${updated.recordId} đã được cập nhật.`,
        type: 'lab_result',
        referenceId: String(updated.recordId),
      });
    }
    return { saved: true };
  }
}
