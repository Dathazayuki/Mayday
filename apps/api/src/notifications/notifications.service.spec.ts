import { vi } from 'vitest';
import { AppException } from '../common/app.exception.js';
import { NotificationsService } from './notifications.service.js';
import type { NotificationsRepository } from './notifications.repository.js';

describe('NotificationsService', () => {
  const repo = {
    upsertFcmToken: vi.fn(),
    listByUser: vi.fn(),
    findById: vi.fn(),
    markRead: vi.fn(),
    deleteById: vi.fn(),
    create: vi.fn(),
  } as unknown as NotificationsRepository;

  const service = new NotificationsService(repo);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('registerToken rejects missing fcm_token with 9101', async () => {
    await expect(service.registerToken(1, { device_type: 'web' })).rejects.toMatchObject({
      code: '9101',
    });
  });

  it('registerToken rejects invalid device_type with 2003', async () => {
    await expect(
      service.registerToken(1, { fcm_token: 'abc', device_type: 'fridge' }),
    ).rejects.toMatchObject({ code: '2003' });
  });

  it('registerToken saves valid token', async () => {
    const saved = {
      id: '1',
      user_id: '10',
      fcm_token: 'tok-123',
      device_type: 'android',
      created_at: '2026-12-14T00:00:00.000Z',
      updated_at: '2026-12-14T00:00:00.000Z',
    };
    vi.mocked(repo.upsertFcmToken).mockResolvedValue(saved as never);
    const result = await service.registerToken(10, { fcm_token: 'tok-123', device_type: 'android' });
    expect(result).toEqual(saved);
  });

  it('markRead rejects missing notification with 9102 and foreign owner with 3106', async () => {
    vi.mocked(repo.findById).mockResolvedValueOnce(null);
    await expect(service.markRead(1, '99')).rejects.toBeInstanceOf(AppException);

    vi.mocked(repo.findById).mockResolvedValueOnce({
      id: '2',
      user_id: '5',
      ownerId: 5,
      title: 'T',
      body: 'B',
      type: 'general',
      avatar: null,
      reference_id: null,
      is_read: '0',
      created_at: '2026-12-14T00:00:00.000Z',
      updated_at: '2026-12-14T00:00:00.000Z',
    });
    await expect(service.markRead(1, '2')).rejects.toMatchObject({ code: '3106' });
  });

  it('remove deletes notification owned by user', async () => {
    vi.mocked(repo.findById).mockResolvedValueOnce({
      id: '3',
      user_id: '1',
      ownerId: 1,
      title: 'T',
      body: 'B',
      type: 'general',
      avatar: null,
      reference_id: null,
      is_read: '0',
      created_at: '2026-12-14T00:00:00.000Z',
      updated_at: '2026-12-14T00:00:00.000Z',
    });
    await service.remove(1, '3');
    expect(repo.deleteById).toHaveBeenCalledWith(3);
  });
});
