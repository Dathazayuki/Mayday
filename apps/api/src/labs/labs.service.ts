import { Injectable } from '@nestjs/common';
import type { LabRequestData, LabResultRequestData } from '@drmayday/shared';
import { AppException } from '../common/app.exception.js';
import { assertOrderAccess, orderText, parseRecordId } from '../common/clinical-order.js';
import { PermissionChecker } from '../permissions/permission-checker.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PATIENT_ROLE_NAME } from '../roles/role-names.js';
import { RolesRepository } from '../roles/roles.repository.js';
import { LabsRepository } from './labs.repository.js';

const MAX_LAB_ITEMS = 20;

@Injectable()
export class LabsService {
  constructor(
    private readonly repo: LabsRepository,
    private readonly roles: RolesRepository,
    private readonly notifications: NotificationsService,
    private readonly permissions: PermissionChecker,
  ) {}

  async createRequest(userId: number, roleId: number, body: unknown): Promise<LabRequestData> {
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw new AppException('2002', { field: 'body' });
    }
    const obj = body as Record<string, unknown>;
    const recordId = parseRecordId(obj.medical_record_id);
    const rawItems = obj.items;
    if (rawItems == null || (Array.isArray(rawItems) && !rawItems.length)) {
      throw new AppException('8101', { field: 'items' });
    }
    if (!Array.isArray(rawItems)) throw new AppException('2002', { field: 'items' });
    if (rawItems.length > MAX_LAB_ITEMS) throw new AppException('2003', { field: 'items' });

    const items = rawItems.map((rawItem: unknown) => {
      if (rawItem === null || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
        throw new AppException('2002', { field: 'items' });
      }
      const item = rawItem as Record<string, unknown>;
      const testName = orderText(item.test_name, 'test_name', 100);
      if (!testName) throw new AppException('8102', { field: 'test_name' });
      return {
        test_name: testName,
        description: orderText(item.description, 'description', 500),
      };
    });
    const note = orderText(obj.note, 'note', 1000) ?? null;
    const role = await this.roles.findById(roleId);
    const { request, patientId } = await this.repo.createRequest(
      { medicalRecordId: recordId, requestedBy: userId, note, items },
      (record) => assertOrderAccess(role?.name ?? '', userId, record),
    );

    await this.notifications.notify({
      userId: patientId,
      title: 'Chỉ định xét nghiệm mới',
      body: `Bác sĩ đã chỉ định ${items.length} xét nghiệm cho bệnh án #${recordId}.`,
      type: 'lab_request',
      referenceId: request.id,
    });

    return request;
  }

  async getResults(
    userId: number,
    roleId: number,
    recordIdRaw: string,
  ): Promise<LabResultRequestData[]> {
    const recordId = parseRecordId(recordIdRaw, 'record_id');
    const role = await this.roles.findById(roleId);
    if (
      !role ||
      (role.name !== PATIENT_ROLE_NAME &&
        !(await this.permissions.roleHasAny(roleId, ['view_medical_records'])))
    ) {
      throw new AppException('3101');
    }
    const record = await this.repo.findMedicalRecord(recordId);
    if (!record) throw new AppException('4001');

    if (role.name === PATIENT_ROLE_NAME && record.patientId !== userId) {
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
    if (!role || role.name === PATIENT_ROLE_NAME) throw new AppException('3101');

    const itemId = parseRecordId(itemIdRaw, 'item_id');
    const obj =
      body !== null && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const resultValue = typeof obj.result_value === 'string' ? obj.result_value.trim() : '';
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
        referenceId: String(updated.requestId),
      });
    }
    return { saved: true };
  }
}
