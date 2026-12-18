import { vi } from 'vitest';
import type { PermissionChecker } from '../permissions/permission-checker.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { RolesRepository } from '../roles/roles.repository.js';
import type { PrescriptionsRepository } from './prescriptions.repository.js';
import { PrescriptionsService } from './prescriptions.service.js';

describe('PrescriptionsService', () => {
  const repo = {
    findMedicalRecord: vi.fn(),
    findByRecordId: vi.fn(),
    create: vi.fn(),
  } as unknown as PrescriptionsRepository;

  const roles = {
    findById: vi.fn(),
  } as unknown as RolesRepository;

  const notifications = {
    notify: vi.fn(),
  } as unknown as NotificationsService;

  const permissions = {
    roleHasAny: vi.fn().mockResolvedValue(true),
  } as unknown as PermissionChecker;

  const service = new PrescriptionsService(repo, roles, notifications, permissions);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(permissions.roleHasAny).mockResolvedValue(true);
  });

  it('rejects empty items with 8001 and missing medicine_name with 8002', async () => {
    await expect(service.create(2, 2, { medical_record_id: '1', items: [] })).rejects.toMatchObject({
      code: '8001',
    });
    await expect(
      service.create(2, 2, { medical_record_id: '1', items: [{ dosage: '10mg' }] }),
    ).rejects.toMatchObject({ code: '8002' });
  });

  it('rejects non-assigned doctor with 3105 and duplicate prescription with 8003', async () => {
    vi.mocked(roles.findById).mockResolvedValue({
      id: 2,
      name: 'bac_si',
      displayName: 'Bác sĩ',
      description: null,
    });
    vi.mocked(repo.create).mockImplementationOnce(async (_input, authorize) => {
      authorize({
        recordId: 10,
        patientId: 50,
        assignedDoctorId: 99,
        status: 'in_progress',
      });
      return null;
    });
    await expect(
      service.create(2, 2, { medical_record_id: '10', items: [{ medicine_name: 'Cetirizine' }] }),
    ).rejects.toMatchObject({ code: '3105' });

    vi.mocked(repo.create).mockImplementationOnce(async (_input, authorize) => {
      authorize({
        recordId: 10,
        patientId: 50,
        assignedDoctorId: 2,
        status: 'in_progress',
      });
      return null;
    });
    await expect(
      service.create(2, 2, { medical_record_id: '10', items: [{ medicine_name: 'Cetirizine' }] }),
    ).rejects.toMatchObject({ code: '8003' });
  });

  it('creates prescription and sends notification to patient', async () => {
    vi.mocked(roles.findById).mockResolvedValue({
      id: 2,
      name: 'bac_si',
      displayName: 'Bác sĩ',
      description: null,
    });
    const created = {
      prescription_id: '7',
      medical_record_id: '10',
      created_by: '2',
      note: 'Uống sau ăn',
      items: [
        {
          prescription_item_id: '1',
          medicine_name: 'Cetirizine',
          dosage: '10mg',
          frequency: '1 lần/ngày',
          duration: '7 ngày',
          instruction: null,
        },
      ],
      created_at: '2026-12-14T00:00:00.000Z',
    };
    vi.mocked(repo.create).mockResolvedValue({ patientId: 50, prescription: created });

    const res = await service.create(2, 2, {
      medical_record_id: '10',
      note: 'Uống sau ăn',
      items: [{ medicine_name: 'Cetirizine', dosage: '10mg' }],
    });
    expect(res).toEqual(created);
    expect(notifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 50, type: 'prescription', referenceId: '7' }),
    );
  });
});
