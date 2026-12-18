import { vi } from 'vitest';
import type { PermissionChecker } from '../permissions/permission-checker.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { RolesRepository } from '../roles/roles.repository.js';
import type { LabsRepository } from './labs.repository.js';
import { LabsService } from './labs.service.js';

describe('LabsService', () => {
  const repo = {
    findMedicalRecord: vi.fn(),
    createRequest: vi.fn(),
    listResultsByRecord: vi.fn(),
    upsertItemResult: vi.fn(),
  } as unknown as LabsRepository;

  const roles = {
    findById: vi.fn(),
  } as unknown as RolesRepository;

  const notifications = {
    notify: vi.fn(),
  } as unknown as NotificationsService;

  const permissions = {
    roleHasAny: vi.fn().mockResolvedValue(true),
  } as unknown as PermissionChecker;

  const service = new LabsService(repo, roles, notifications, permissions);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(permissions.roleHasAny).mockResolvedValue(true);
  });

  it('rejects empty items with 8101 and missing test_name with 8102', async () => {
    await expect(
      service.createRequest(2, 2, { medical_record_id: '1', items: [] }),
    ).rejects.toMatchObject({ code: '8101' });
    await expect(
      service.createRequest(2, 2, { medical_record_id: '1', items: [{ description: 'abc' }] }),
    ).rejects.toMatchObject({ code: '8102' });
  });

  it('blocks patient from viewing another patient lab results with 3106', async () => {
    vi.mocked(repo.findMedicalRecord).mockResolvedValue({
      recordId: 10,
      patientId: 99,
      assignedDoctorId: 2,
      status: 'in_progress',
    });
    vi.mocked(roles.findById).mockResolvedValue({
      id: 4,
      name: 'benh_nhan',
      displayName: 'Bệnh nhân',
      description: null,
    });

    await expect(service.getResults(50, 4, '10')).rejects.toMatchObject({ code: '3106' });
  });

  it('creates lab request and notifies patient', async () => {
    vi.mocked(roles.findById).mockResolvedValue({
      id: 2,
      name: 'bac_si',
      displayName: 'Bác sĩ',
      description: null,
    });
    const created = {
      id: '3',
      medical_record_id: '10',
      requested_by: '2',
      status: 'pending' as const,
      note: null,
      items: [{ id: '1', test_name: 'IgE toàn phần', description: null }],
      created_at: '2026-12-14T00:00:00.000Z',
    };
    vi.mocked(repo.createRequest).mockResolvedValue({ request: created, patientId: 50 });

    const res = await service.createRequest(2, 2, {
      medical_record_id: '10',
      items: [{ test_name: 'IgE toàn phần' }],
    });
    expect(res).toEqual(created);
    expect(notifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 50, type: 'lab_request', referenceId: '3' }),
    );
  });
});
