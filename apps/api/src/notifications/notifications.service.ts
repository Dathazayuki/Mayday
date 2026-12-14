import { Injectable } from '@nestjs/common';
import {
  DEVICE_TYPES,
  LIMIT_DEFAULT,
  LIMIT_MAX,
  PAGE_DEFAULT,
  type DeviceType,
  type FcmTokenData,
  type NotificationData,
} from '@drmayday/shared';
import { AppException } from '../common/app.exception.js';
import { Paginated } from '../common/paginated.js';
import { NotificationsRepository } from './notifications.repository.js';

function parsePositiveInt(raw: string, fallback: number, max?: number): number {
  if (!raw || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) return fallback;
  return max ? Math.min(n, max) : n;
}

function parseId(raw: string): number {
  if (!/^\d+$/.test(raw)) throw new AppException('9102');
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppException('9102');
  return id;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly repo: NotificationsRepository) {}

  async registerToken(userId: number, body: unknown): Promise<FcmTokenData> {
    const obj =
      body !== null && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const rawToken = obj.fcm_token;
    if (rawToken === undefined || rawToken === null || rawToken === '') {
      throw new AppException('9101', { field: 'fcm_token' });
    }
    if (typeof rawToken !== 'string' || rawToken.trim() === '') {
      throw new AppException('9101', { field: 'fcm_token' });
    }
    const rawDevice = obj.device_type;
    let deviceType: DeviceType = 'web';
    if (rawDevice !== undefined && rawDevice !== null && rawDevice !== '') {
      if (typeof rawDevice !== 'string') {
        throw new AppException('2002', { field: 'device_type' });
      }
      const normalized = rawDevice.trim().toLowerCase() as DeviceType;
      if (!(DEVICE_TYPES as readonly string[]).includes(normalized)) {
        throw new AppException('2003', { field: 'device_type' });
      }
      deviceType = normalized;
    }
    return this.repo.upsertFcmToken(userId, rawToken.trim(), deviceType);
  }

  async list(
    userId: number,
    pageRaw?: string,
    limitRaw?: string,
  ): Promise<Paginated<NotificationData>> {
    const page = parsePositiveInt(pageRaw ?? '', PAGE_DEFAULT);
    const limit = parsePositiveInt(limitRaw ?? '', LIMIT_DEFAULT, LIMIT_MAX);
    const { items, total } = await this.repo.listByUser(userId, page, limit);
    return new Paginated(items, total);
  }

  async markRead(userId: number, idRaw: string): Promise<NotificationData> {
    const id = parseId(idRaw);
    const existing = await this.repo.findById(id);
    if (!existing) throw new AppException('9102');
    if (existing.ownerId !== userId) throw new AppException('3106');
    const updated = await this.repo.markRead(id);
    if (!updated) throw new AppException('9102');
    return updated;
  }

  async remove(userId: number, idRaw: string): Promise<void> {
    const id = parseId(idRaw);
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
