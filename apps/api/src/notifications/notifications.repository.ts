import { Injectable } from '@nestjs/common';
import type { DeviceType, FcmTokenData, NotificationData } from '@drmayday/shared';
import { PrismaService } from '../prisma/prisma.service.js';

const MAX_TOKENS_PER_USER = 10;

interface FcmTokenRow {
  id: bigint;
  user_id: bigint;
  fcm_token: string;
  device_type: string;
  created_at: Date;
  updated_at: Date;
}

interface NotificationRow {
  id: bigint;
  user_id: bigint;
  title: string;
  body: string;
  type: string;
  avatar: string | null;
  reference_id: string | null;
  is_read: number;
  created_at: Date;
  updated_at: Date;
}

function toFcmToken(row: FcmTokenRow): FcmTokenData {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    fcm_token: row.fcm_token,
    device_type: row.device_type as DeviceType,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

function toNotification(row: NotificationRow): NotificationData {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    title: row.title,
    body: row.body,
    type: row.type,
    avatar: row.avatar,
    reference_id: row.reference_id,
    is_read: row.is_read === 1 ? '1' : '0',
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

@Injectable()
export class NotificationsRepository {
  private ready?: Promise<void>;

  constructor(private readonly prisma: PrismaService) {}

  async ensureTables(): Promise<void> {
    if (!this.ready) {
      this.ready = this.createTables().catch((err: unknown) => {
        this.ready = undefined;
        throw err;
      });
    }
    await this.ready;
  }

  private async createTables(): Promise<void> {
    const db = this.prisma.db;
    await db.$executeRaw`
      CREATE TABLE IF NOT EXISTS user_fcm_tokens (
        id BIGSERIAL PRIMARY KEY,
        user_id BIGINT NOT NULL,
        fcm_token TEXT NOT NULL,
        device_type VARCHAR(20) NOT NULL DEFAULT 'web',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, fcm_token)
      )
    `;
    await db.$executeRaw`
      CREATE INDEX IF NOT EXISTS idx_fcm_token ON user_fcm_tokens USING HASH (fcm_token)
    `;
    await db.$executeRaw`
      CREATE TABLE IF NOT EXISTS notifications (
        id BIGSERIAL PRIMARY KEY,
        user_id BIGINT NOT NULL,
        title VARCHAR(255) NOT NULL,
        body TEXT NOT NULL,
        type VARCHAR(50) NOT NULL DEFAULT 'general',
        avatar TEXT NULL,
        reference_id VARCHAR(64) NULL,
        is_read SMALLINT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await db.$executeRaw`
      CREATE INDEX IF NOT EXISTS idx_notifications_user_created
      ON notifications (user_id, created_at DESC, id DESC)
    `;
  }

  async upsertFcmToken(
    userId: number,
    fcmToken: string,
    deviceType: DeviceType,
  ): Promise<FcmTokenData> {
    await this.ensureTables();
    const owner = BigInt(userId);
    return this.prisma.db.$transaction(async (tx) => {
      // Khóa token trước khi tìm chủ cũ. Khóa các chủ theo thứ tự cố định để hai thiết bị
      // chuyển tài khoản đồng thời không tranh chấp khi giới hạn số token của mỗi người.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(1, hashtext(${fcmToken}))`;
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(user_id) FROM (
          SELECT user_id FROM user_fcm_tokens WHERE fcm_token = ${fcmToken}
          UNION SELECT ${owner}::bigint
        ) AS owners ORDER BY user_id
      `;
      // Bảng cũ chỉ có UNIQUE (user_id, fcm_token), có thể đã lưu token cho nhiều chủ.
      await tx.$executeRaw`
        DELETE FROM user_fcm_tokens WHERE fcm_token = ${fcmToken} AND user_id <> ${owner}
      `;
      const rows = await tx.$queryRaw<FcmTokenRow[]>`
        INSERT INTO user_fcm_tokens (user_id, fcm_token, device_type, updated_at)
        VALUES (${owner}, ${fcmToken}, ${deviceType}, clock_timestamp())
        ON CONFLICT (user_id, fcm_token) DO UPDATE
          SET device_type = EXCLUDED.device_type, updated_at = EXCLUDED.updated_at
        RETURNING id, user_id, fcm_token, device_type, created_at, updated_at
      `;
      await tx.$executeRaw`
        DELETE FROM user_fcm_tokens WHERE id IN (
          SELECT id FROM user_fcm_tokens WHERE user_id = ${owner}
          ORDER BY updated_at DESC, id DESC OFFSET ${MAX_TOKENS_PER_USER}
        )
      `;
      return toFcmToken(rows[0]!);
    });
  }

  async listByUser(
    userId: number,
    page: number,
    limit: number,
  ): Promise<{ items: NotificationData[]; total: number }> {
    await this.ensureTables();
    const offset = (page - 1) * limit;
    const [rows, countRows] = await Promise.all([
      this.prisma.db.$queryRaw<NotificationRow[]>`
        SELECT id, user_id, title, body, type, avatar, reference_id, is_read, created_at, updated_at
        FROM notifications
        WHERE user_id = ${BigInt(userId)}
        ORDER BY created_at DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `,
      this.prisma.db.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(*)::bigint AS count
        FROM notifications
        WHERE user_id = ${BigInt(userId)}
      `,
    ]);
    return {
      items: rows.map(toNotification),
      total: Number(countRows[0]?.count ?? 0),
    };
  }

  async findById(id: number): Promise<(NotificationData & { ownerId: number }) | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<NotificationRow[]>`
      SELECT id, user_id, title, body, type, avatar, reference_id, is_read, created_at, updated_at
      FROM notifications
      WHERE id = ${BigInt(id)}
      LIMIT 1
    `;
    const row = rows[0];
    if (!row) return null;
    return { ...toNotification(row), ownerId: Number(row.user_id) };
  }

  async markRead(id: number): Promise<NotificationData | null> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<NotificationRow[]>`
      UPDATE notifications
      SET is_read = 1, updated_at = NOW()
      WHERE id = ${BigInt(id)}
      RETURNING id, user_id, title, body, type, avatar, reference_id, is_read, created_at, updated_at
    `;
    return rows[0] ? toNotification(rows[0]) : null;
  }

  async deleteById(id: number): Promise<void> {
    await this.ensureTables();
    await this.prisma.db.$executeRaw`
      DELETE FROM notifications WHERE id = ${BigInt(id)}
    `;
  }

  async create(input: {
    userId: number;
    title: string;
    body: string;
    type: string;
    avatar?: string | null;
    referenceId?: string | null;
  }): Promise<NotificationData> {
    await this.ensureTables();
    const rows = await this.prisma.db.$queryRaw<NotificationRow[]>`
      INSERT INTO notifications (user_id, title, body, type, avatar, reference_id)
      VALUES (
        ${BigInt(input.userId)},
        ${input.title},
        ${input.body},
        ${input.type},
        ${input.avatar ?? null},
        ${input.referenceId ?? null}
      )
      RETURNING id, user_id, title, body, type, avatar, reference_id, is_read, created_at, updated_at
    `;
    return toNotification(rows[0]!);
  }
}
