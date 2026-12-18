import { Injectable } from '@nestjs/common';
import type { PrescriptionData, PrescriptionItemInput } from '@drmayday/shared';
import { AppException } from '../common/app.exception.js';
import { assertOrderAccess, orderText, parseRecordId } from '../common/clinical-order.js';
import { PermissionChecker } from '../permissions/permission-checker.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PATIENT_ROLE_NAME } from '../roles/role-names.js';
import { RolesRepository } from '../roles/roles.repository.js';
import { PrescriptionsRepository } from './prescriptions.repository.js';

@Injectable()
export class PrescriptionsService {
  constructor(
    private readonly repo: PrescriptionsRepository,
    private readonly roles: RolesRepository,
    private readonly notifications: NotificationsService,
    private readonly permissions: PermissionChecker,
  ) {}

  async create(userId: number, roleId: number, body: unknown): Promise<PrescriptionData> {
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw new AppException('2002', { field: 'body' });
    }
    const obj = body as Record<string, unknown>;
    const recordId = parseRecordId(obj.medical_record_id);
    const rawItems = obj.items === undefined ? obj.medicines : obj.items;
    if (rawItems == null || (Array.isArray(rawItems) && !rawItems.length)) {
      throw new AppException('8001', { field: 'items' });
    }
    if (!Array.isArray(rawItems)) throw new AppException('2002', { field: 'items' });
    if (rawItems.length > 30) throw new AppException('2003', { field: 'items' });

    const items: PrescriptionItemInput[] = rawItems.map((value: unknown) => {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        throw new AppException('2002', { field: 'items' });
      }
      const item = value as Record<string, unknown>;
      const name = orderText(item.medicine_name, 'medicine_name', 100);
      if (!name) throw new AppException('8002', { field: 'medicine_name' });
      return {
        medicine_name: name,
        dosage: orderText(item.dosage, 'dosage', 50),
        frequency: orderText(item.frequency, 'frequency', 50),
        duration: orderText(item.duration, 'duration', 50),
        instruction: orderText(item.instruction, 'instruction', 500),
      };
    });
    const note = orderText(obj.note, 'note', 1000) ?? null;
    const role = await this.roles.findById(roleId);
    const created = await this.repo.create(
      { medicalRecordId: recordId, createdBy: userId, note, items },
      (record) => assertOrderAccess(role?.name ?? '', userId, record),
    );
    if (!created) throw new AppException('8003');

    await this.notifications.notify({
      userId: created.patientId,
      title: 'Đơn thuốc mới',
      body: `Bác sĩ đã kê đơn thuốc (${items.length} loại thuốc) cho bệnh án #${recordId}.`,
      type: 'prescription',
      referenceId: created.prescription.prescription_id,
    });

    return created.prescription;
  }

  async getByRecordId(
    userId: number,
    roleId: number,
    recordIdRaw: string,
  ): Promise<PrescriptionData | null> {
    const recordId = parseRecordId(recordIdRaw);
    const role = await this.roles.findById(roleId);
    const isPatient = role?.name === PATIENT_ROLE_NAME;
    if (
      !role ||
      (!isPatient && !(await this.permissions.roleHasAny(roleId, ['view_medical_records'])))
    ) {
      throw new AppException('3101');
    }
    const record = await this.repo.findMedicalRecord(recordId);
    if (!record) throw new AppException('4001');
    if (isPatient && record.patientId !== userId) {
      throw new AppException('3106');
    }
    return this.repo.findByRecordId(recordId);
  }
}
