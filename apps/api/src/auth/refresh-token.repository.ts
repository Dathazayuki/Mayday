import { createHash } from 'node:crypto';
import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

export interface StoredRefreshToken {
  userId: number;
  tokenHash: string;
  expiresAt: Date;
}

function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

/**
 * Lưu refresh_token theo cơ chế 1 thiết bị (SLIDE2 06/12/2026): mỗi user_id chỉ có tối đa 1 phiên
 * refresh_token hoạt động; đăng nhập trên thiết bị mới sẽ ghi đè bản ghi cũ.
 * Khi chạy unit test không có PrismaService sẽ dùng Map trong bộ nhớ.
 */
@Injectable()
export class RefreshTokenRepository {
  private ready?: Promise<void>;
  private readonly memory = new Map<number, StoredRefreshToken>();

  constructor(@Optional() private readonly prisma?: PrismaService) {}

  private hasDb(): boolean {
    if (!this.prisma) return false;
    try {
      void this.prisma.db;
      return true;
    } catch {
      return false;
    }
  }

  private async ensureTable(): Promise<void> {
    if (!this.prisma) return;
    if (!this.ready) {
      this.ready = this.prisma.db
        .$executeRaw`
          CREATE TABLE IF NOT EXISTS auth_refresh_tokens (
            user_id BIGINT PRIMARY KEY,
            token_hash VARCHAR(64) NOT NULL,
            expires_at TIMESTAMPTZ NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )
        `
        .then(() => undefined)
        .catch((err: unknown) => {
          this.ready = undefined;
          throw err;
        });
    }
    await this.ready;
  }

  async saveForUser(userId: number, rawToken: string, expiresAt: Date): Promise<void> {
    const tokenHash = hashToken(rawToken);
    if (!this.hasDb() || !this.prisma) {
      this.memory.set(userId, { userId, tokenHash, expiresAt });
      return;
    }
    await this.ensureTable();
    await this.prisma.db.$executeRaw`
      INSERT INTO auth_refresh_tokens (user_id, token_hash, expires_at, updated_at)
      VALUES (${BigInt(userId)}, ${tokenHash}, ${expiresAt}, NOW())
      ON CONFLICT (user_id) DO UPDATE
        SET token_hash = EXCLUDED.token_hash,
            expires_at = EXCLUDED.expires_at,
            updated_at = NOW()
    `;
  }

  async findValid(rawToken: string, now: Date): Promise<StoredRefreshToken | null> {
    const tokenHash = hashToken(rawToken);
    if (!this.hasDb() || !this.prisma) {
      for (const entry of this.memory.values()) {
        if (entry.tokenHash === tokenHash && entry.expiresAt.getTime() > now.getTime()) {
          return entry;
        }
      }
      return null;
    }
    await this.ensureTable();
    const rows = await this.prisma.db.$queryRaw<
      { user_id: bigint; token_hash: string; expires_at: Date }[]
    >`
      SELECT user_id, token_hash, expires_at
      FROM auth_refresh_tokens
      WHERE token_hash = ${tokenHash} AND expires_at > ${now}
      LIMIT 1
    `;
    const row = rows[0];
    if (!row) return null;
    return { userId: Number(row.user_id), tokenHash: row.token_hash, expiresAt: row.expires_at };
  }

  async revokeForUser(userId: number): Promise<void> {
    this.memory.delete(userId);
    if (!this.hasDb() || !this.prisma) return;
    await this.ensureTable();
    await this.prisma.db.$executeRaw`
      DELETE FROM auth_refresh_tokens WHERE user_id = ${BigInt(userId)}
    `;
  }

  /** Xóa liên kết FCM token của người dùng khi đăng xuất (SLIDE2 06/12/2026). */
  async deleteUserFcmTokens(userId: number): Promise<void> {
    if (!this.hasDb() || !this.prisma) return;
    await this.prisma.db.$executeRaw`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'user_fcm_tokens'
        ) THEN
          DELETE FROM user_fcm_tokens WHERE user_id = ${BigInt(userId)};
        END IF;
      END $$;
    `;
  }

  clearMemory(): void {
    this.memory.clear();
  }
}
