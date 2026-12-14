import { createHash } from 'node:crypto';
import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

export type SessionPlatform = 'WEB' | 'ANDROID' | 'IOS';

export interface CreatedSession {
  sessionId: number;
}

export interface RotatedSession {
  status: 'OK' | 'KHONG_HOP_LE' | 'DA_THU_HOI' | 'HET_HAN' | 'TAI_SU_DUNG';
  userId?: number;
  accountId?: number;
  sessionId?: number;
}

interface MemoryTokenEntry {
  sessionId: number;
  userId: number;
  accountId: number;
  tokenHashHex: string;
  expiresAt: number;
  usedAt: number | null;
  revoked: boolean;
}

function sha256Buffer(raw: string): Buffer {
  return createHash('sha256').update(raw).digest();
}

function sha256Hex(raw: string): string {
  return sha256Buffer(raw).toString('hex');
}

function normalizePlatform(raw?: string): SessionPlatform {
  const upper = (raw ?? 'WEB').trim().toUpperCase();
  if (upper === 'ANDROID' || upper === 'IOS' || upper === 'WEB') return upper;
  return 'WEB';
}

function normalizeDeviceName(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, 150);
}

function normalizeIp(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/^::ffff:/i, '');
  if (!trimmed) return null;
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(trimmed) || trimmed.includes(':')) {
    return trimmed;
  }
  return null;
}

/**
 * Tầng dữ liệu phiên đăng nhập & refresh token theo hợp đồng nhóm DB (`30_11_ver2`):
 * - Gọi trực tiếp các hàm SQL chính thức:
 *   `fn_tao_phien_dang_nhap`, `fn_lam_moi_refresh_token`, `fn_thu_hoi_phien`,
 *   `fn_thu_hoi_moi_phien`, `fn_phien_con_hieu_luc`.
 * - Chỉ truyền SHA-256 `BYTEA` 32 byte, không lưu token gốc.
 * - Khi chạy unit test không có PrismaService (hoặc CSDL cũ chưa chạy migration 30_11_ver2)
 *   sẽ tự động dùng fallback bộ nhớ để không làm hỏng test.
 */
@Injectable()
export class RefreshTokenRepository {
  private officialFnCheck?: Promise<boolean>;
  private nextMemorySessionId = 1;
  private readonly memoryTokens = new Map<string, MemoryTokenEntry>();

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

  private async hasOfficialFunctions(): Promise<boolean> {
    if (!this.hasDb() || !this.prisma) return false;
    if (!this.officialFnCheck) {
      this.officialFnCheck = this.prisma.db
        .$queryRaw<{ exists: boolean }[]>`
          SELECT to_regprocedure('public.fn_tao_phien_dang_nhap(bigint,bytea,text,text,inet)') IS NOT NULL AS exists
        `
        .then((rows) => Boolean(rows[0]?.exists))
        .catch(() => {
          this.officialFnCheck = undefined;
          return false;
        });
    }
    return this.officialFnCheck;
  }

  /**
   * Tạo phiên đăng nhập mới (kèm cơ chế 1 thiết bị: thu hồi các phiên cũ trước khi tạo phiên mới).
   * Gọi `fn_thu_hoi_moi_phien` + `fn_tao_phien_dang_nhap` trên CSDL `30_11_ver2`.
   */
  async createSession(input: {
    userId: number;
    accountId: number;
    rawToken: string;
    platform?: string;
    deviceName?: string;
    ip?: string;
    fallbackTtlMs?: number;
  }): Promise<CreatedSession> {
    const platform = normalizePlatform(input.platform);
    const deviceName = normalizeDeviceName(input.deviceName);
    const ip = normalizeIp(input.ip);

    if (await this.hasOfficialFunctions()) {
      const db = this.prisma!.db;
      const hash = sha256Buffer(input.rawToken);
      await db.$executeRaw`
        SELECT public.fn_thu_hoi_moi_phien(
          ${BigInt(input.accountId)}::bigint,
          'DANG_XUAT'::text,
          ${BigInt(input.userId)}::bigint,
          NULL::bigint
        )
      `;
      const rows = await db.$queryRaw<{ ma_phien_dang_nhap: bigint }[]>`
        SELECT public.fn_tao_phien_dang_nhap(
          ${BigInt(input.accountId)}::bigint,
          ${hash}::bytea,
          ${platform}::text,
          ${deviceName}::text,
          ${ip}::inet
        ) AS ma_phien_dang_nhap
      `;
      return { sessionId: Number(rows[0]!.ma_phien_dang_nhap) };
    }

    // Fallback bộ nhớ (unit test / CSDL cũ chưa chạy migration 30_11_ver2)
    for (const entry of this.memoryTokens.values()) {
      if (entry.accountId === input.accountId) entry.revoked = true;
    }
    const sessionId = this.nextMemorySessionId++;
    const tokenHashHex = sha256Hex(input.rawToken);
    this.memoryTokens.set(tokenHashHex, {
      sessionId,
      userId: input.userId,
      accountId: input.accountId,
      tokenHashHex,
      expiresAt: Date.now() + (input.fallbackTtlMs ?? 30 * 24 * 60 * 60 * 1000),
      usedAt: null,
      revoked: false,
    });
    return { sessionId };
  }

  /**
   * Xoay vòng refresh token bằng `fn_lam_moi_refresh_token(hash_cu, hash_moi, ip)`.
   * Luôn chạy trong lệnh tự COMMIT (không rollback kể cả khi trả TAI_SU_DUNG).
   */
  async rotateToken(input: {
    oldRawToken: string;
    newRawToken: string;
    ip?: string;
    now?: Date;
  }): Promise<RotatedSession> {
    const ip = normalizeIp(input.ip);
    const nowMs = (input.now ?? new Date()).getTime();

    if (await this.hasOfficialFunctions()) {
      const db = this.prisma!.db;
      const oldHash = sha256Buffer(input.oldRawToken);
      const newHash = sha256Buffer(input.newRawToken);

      const res = await db.$queryRaw<{ status: string }[]>`
        SELECT public.fn_lam_moi_refresh_token(
          ${oldHash}::bytea,
          ${newHash}::bytea,
          ${ip}::inet
        ) AS status
      `;
      const status = (res[0]?.status ?? 'KHONG_HOP_LE') as RotatedSession['status'];
      if (status !== 'OK') return { status };

      const ownerRows = await db.$queryRaw<
        { ma_phien_dang_nhap: bigint; ma_tai_khoan: bigint; ma_nguoi: bigint }[]
      >`
        SELECT p.ma_phien_dang_nhap, p.ma_tai_khoan, t.ma_nguoi
        FROM public.refreshtoken r
        JOIN public.phiendangnhap p ON p.ma_phien_dang_nhap = r.ma_phien_dang_nhap
        JOIN public.taikhoan t ON t.ma_tai_khoan = p.ma_tai_khoan
        WHERE r.token_hash = ${newHash}::bytea
        LIMIT 1
      `;
      const owner = ownerRows[0];
      if (!owner) return { status: 'KHONG_HOP_LE' };
      return {
        status: 'OK',
        sessionId: Number(owner.ma_phien_dang_nhap),
        accountId: Number(owner.ma_tai_khoan),
        userId: Number(owner.ma_nguoi),
      };
    }

    // Fallback bộ nhớ
    const oldHex = sha256Hex(input.oldRawToken);
    const entry = this.memoryTokens.get(oldHex);
    if (!entry) return { status: 'KHONG_HOP_LE' };
    if (entry.revoked) return { status: 'DA_THU_HOI' };
    if (entry.expiresAt <= nowMs) return { status: 'HET_HAN' };
    if (entry.usedAt !== null) {
      // Phát hiện tái sử dụng token cũ → thu hồi cả phiên
      for (const item of this.memoryTokens.values()) {
        if (item.sessionId === entry.sessionId) item.revoked = true;
      }
      return { status: 'TAI_SU_DUNG' };
    }
    entry.usedAt = nowMs;
    const newHex = sha256Hex(input.newRawToken);
    this.memoryTokens.set(newHex, {
      sessionId: entry.sessionId,
      userId: entry.userId,
      accountId: entry.accountId,
      tokenHashHex: newHex,
      expiresAt: entry.expiresAt,
      usedAt: null,
      revoked: false,
    });
    return {
      status: 'OK',
      sessionId: entry.sessionId,
      accountId: entry.accountId,
      userId: entry.userId,
    };
  }

  /** Thu hồi một phiên bằng `fn_thu_hoi_phien` (khi đăng xuất). */
  async revokeSession(input: {
    sessionId: number;
    accountId: number;
    actorUserId: number;
    reason?: 'DANG_XUAT' | 'MAT_THIET_BI' | 'QUAN_TRI';
  }): Promise<void> {
    const reason = input.reason ?? 'DANG_XUAT';
    if (await this.hasOfficialFunctions()) {
      await this.prisma!.db.$executeRaw`
        SELECT public.fn_thu_hoi_phien(
          ${BigInt(input.sessionId)}::bigint,
          ${BigInt(input.accountId)}::bigint,
          ${reason}::text,
          ${BigInt(input.actorUserId)}::bigint
        )
      `;
      return;
    }
    for (const item of this.memoryTokens.values()) {
      if (item.sessionId === input.sessionId) item.revoked = true;
    }
  }

  /** Thu hồi mọi phiên của tài khoản bằng `fn_thu_hoi_moi_phien`. */
  async revokeAllSessions(input: {
    accountId: number;
    actorUserId: number;
    reason?: 'DANG_XUAT' | 'MAT_THIET_BI' | 'QUAN_TRI';
  }): Promise<void> {
    const reason = input.reason ?? 'DANG_XUAT';
    if (await this.hasOfficialFunctions()) {
      await this.prisma!.db.$executeRaw`
        SELECT public.fn_thu_hoi_moi_phien(
          ${BigInt(input.accountId)}::bigint,
          ${reason}::text,
          ${BigInt(input.actorUserId)}::bigint,
          NULL::bigint
        )
      `;
      return;
    }
    for (const item of this.memoryTokens.values()) {
      if (item.accountId === input.accountId) item.revoked = true;
    }
  }

  /** Kiểm tra phiên còn hiệu lực bằng `fn_phien_con_hieu_luc(sid)`. */
  async isSessionActive(sessionId: number): Promise<boolean> {
    if (await this.hasOfficialFunctions()) {
      const rows = await this.prisma!.db.$queryRaw<{ active: boolean }[]>`
        SELECT public.fn_phien_con_hieu_luc(${BigInt(sessionId)}::bigint) AS active
      `;
      return Boolean(rows[0]?.active);
    }
    const now = Date.now();
    for (const item of this.memoryTokens.values()) {
      if (item.sessionId === sessionId && !item.revoked && item.expiresAt > now) return true;
    }
    return false;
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
    this.memoryTokens.clear();
    this.nextMemorySessionId = 1;
  }
}
