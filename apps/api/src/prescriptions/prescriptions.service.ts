import { Injectable } from '@nestjs/common';
import type { PrescriptionData, PrescriptionItemInput } from '@drmayday/shared';
import { AppException } from '../common/app.exception.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ADMIN_ROLE_NAME, PATIENT_ROLE_NAME } from '../roles/role-names.js';
import { RolesRepository } from '../roles/roles.repository.js';
import { PrescriptionsRepository } from './prescriptions.repository.js';

function parseRecordId(raw: unknown): number {
  if (raw === undefined || raw === null || raw === '') {
    throw new AppException('2001', { field: 'medical_record_id' });
  }
  const str = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  if (!/^\d+$/.test(str)) throw new AppException('2003', { field: 'medical_record_id' });
  const id = Number(str);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new AppException('2003', { field: 'medical_record_id' });
  }
  return id;
}

@Injectable()
export class PrescriptionsService {
  constructor(
    private readonly repo: PrescriptionsRepository,
    private readonly roles: RolesRepository,
    private readonly notifications: NotificationsService,
  ) {}

  async create(userId: number, roleId: number, body: unknown): Promise<PrescriptionData> {
    const obj =
      body !== null && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};

    const recordId = parseRecordId(obj.medical_record_id);
    const rawItems = obj.items ?? obj.medicines;
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      throw new AppException('8001', { field: 'items' });
    }

    const items: PrescriptionItemInput[] = [];
    for (const rawItem of rawItems) {
      if (rawItem === null || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
        throw new AppException('8002', { field: 'medicine_name' });
      }
      const itemObj = rawItem as Record<string, unknown>;
      const name = typeof itemObj.medicine_name === 'string' ? itemObj.medicine_name.trim() : '';
      if (!name) throw new AppException('8002', { field: 'medicine_name' });
      items.push({
        medicine_name: name,
        dosage: typeof itemObj.dosage === 'string' ? itemObj.dosage : undefined,
        frequency: typeof itemObj.frequency === 'string' ? itemObj.frequency : undefined,
        duration: typeof itemObj.duration === 'string' ? itemObj.duration : undefined,
        instruction: typeof itemObj.instruction === 'string' ? itemObj.instruction : undefined,
      });
    }

    const role = await this.roles.findById(roleId);
    const roleName = role?.name ?? '';
    if (roleName === PATIENT_ROLE_NAME) throw new AppException('3105');

    const record = await this.repo.findMedicalRecord(recordId);
    if (!record) throw new AppException('4001');

    const isAdmin = roleName === ADMIN_ROLE_NAME;
    if (!isAdmin && record.assignedDoctorId !== null && record.assignedDoctorId !== userId) {
      throw new AppException('3105');
    }

    const existing = await this.repo.findByRecordId(recordId);
    if (existing) throw new AppException('8003');

    const note = typeof obj.note === 'string' && obj.note.trim() ? obj.note.trim() : null;
    const created = await this.repo.create({
      medicalRecordId: recordId,
      createdBy: userId,
      note,
      items,
    });

    await this.notifications.notify({
      userId: record.patientId,
      title: 'Đơn thuốc mới',
      body: `Bác sĩ đã kê đơn thuốc (${items.length} loại thuốc) cho bệnh án #${recordId}.`,
      type: 'prescription',
      referenceId: String(recordId),
    });

    return created;
  }

  async getByRecordId(
    userId: number,
    roleId: number,
    recordIdRaw: string,
  ): Promise<PrescriptionData | null> {
    const recordId = parseRecordId(recordIdRaw);
    const record = await this.repo.findMedicalRecord(recordId);
    if (!record) throw new AppException('4001');

    const role = await this.roles.findById(roleId);
    if (role?.name === PATIENT_ROLE_NAME && record.patientId !== userId) {
      throw new AppException('3106');
    }
    return this.repo.findByRecordId(recordId);
  }
}
