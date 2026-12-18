import { Injectable } from '@nestjs/common';
import { DEVICE_TYPES, type FcmTokenData, type NotificationData } from '@drmayday/shared';
import { AppException } from '../common/app.exception.js';
import { Paginated, type PaginationQuery } from '../common/paginated.js';
import { NotificationsRepository } from './notifications.repository.js';

const MAX_FCM_TOKEN_LENGTH = 512;

@Injectable()
export class NotificationsService {
  constructor(private readonly repo: NotificationsRepository) {}

  async registerToken(userId: number, body: unknown): Promise<FcmTokenData> {
    const obj =
      body !== null && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const rawToken = obj.fcm_token;
    if (rawToken === undefined || rawToken === null) {
      throw new AppException('9101', { field: 'fcm_token' });
    }
    if (typeof rawToken !== 'string') throw new AppException('2002', { field: 'fcm_token' });
    const token = rawToken.trim();
    if (!token) throw new AppException('9101', { field: 'fcm_token' });
    if (token.length > MAX_FCM_TOKEN_LENGTH) throw new AppException('2003', { field: 'fcm_token' });

    const device = obj.device_type;
    if (device === undefined || device === null) {
      throw new AppException('2001', { field: 'device_type' });
    }
    if (typeof device !== 'string') throw new AppException('2002', { field: 'device_type' });
    const deviceType = DEVICE_TYPES.find((value) => value === device);
    if (!deviceType) throw new AppException('2003', { field: 'device_type' });
    return this.repo.upsertFcmToken(userId, token, deviceType);
  }

  async list(
    userId: number,
    { page, limit }: PaginationQuery,
  ): Promise<Paginated<NotificationData>> {
    const { items, total } = await this.repo.listByUser(userId, page, limit);
    return new Paginated(items, total);
  }

  async markRead(userId: number, id: number): Promise<NotificationData> {
    const existing = await this.repo.findById(id);
    if (!existing) throw new AppException('9102');
    if (existing.ownerId !== userId) throw new AppException('3106');
    const updated = await this.repo.markRead(id);
    if (!updated) throw new AppException('9102');
    return updated;
  }

  async remove(userId: number, id: number): Promise<void> {
    const existing = await this.repo.findById(id);
    if (!existing) throw new AppException('9102');
    if (existing.ownerId !== userId) throw new AppException('3106');
    await this.repo.deleteById(id);
  }

  async notify(input: {
    userId: number;
    title: string;
    body: string;
    type: string;
    referenceId?: string | null;
  }): Promise<void> {
    try {
      await this.repo.create(input);
    } catch {
      // Không để lỗi tạo thông báo làm hỏng luồng lâm sàng chính.
    }
  }
}
