import { Injectable } from '@nestjs/common';
import type { DeviceType, FcmTokenData, NotificationData } from '@drmayday/shared';
import { AppException } from '../common/app.exception.js';
import { Prisma } from '../generated/prisma/client.js';
import { fromDbId, toDbId } from '../prisma/db-id.js';
import { PrismaService } from '../prisma/prisma.service.js';

const MAX_TOKENS_PER_USER = 10;
const APP_CODE = 'DR_MAYDAY';

const PLATFORM_TO_DB: Record<DeviceType, 'ANDROID' | 'IOS' | 'WEB'> = {
  android: 'ANDROID',
  ios: 'IOS',
  web: 'WEB',
};

const DB_TO_PLATFORM: Record<string, DeviceType> = {
  ANDROID: 'android',
  IOS: 'ios',
  WEB: 'web',
};

const TYPE_TO_CATEGORY: Record<string, string> = {
  prescription: 'DON_THUOC',
  DON_THUOC: 'DON_THUOC',
  lab_request: 'KET_QUA_CAN_LAM_SANG',
  lab_result: 'KET_QUA_CAN_LAM_SANG',
  KET_QUA_CAN_LAM_SANG: 'KET_QUA_CAN_LAM_SANG',
  follow_up: 'NHAC_TAI_KHAM',
  NHAC_TAI_KHAM: 'NHAC_TAI_KHAM',
  uas7: 'NHAC_NHAT_KY',
  diary: 'NHAC_NHAT_KY',
  NHAC_NHAT_KY: 'NHAC_NHAT_KY',
  general: 'HE_THONG',
  HE_THONG: 'HE_THONG',
};

interface FcmTokenRow {
  id: bigint;
  user_id: bigint;
  fcm_token: string;
  nen_tang: string | null;
  created_at: Date;
  updated_at: Date;
}

interface NotificationRow {
  id: bigint;
  account_id: bigint;
  user_id: bigint;
  title: string;
  body: string | null;
  category: string;
  du_lieu: Prisma.JsonValue | null;
  read_at: Date | null;
  created_at: Date;
}

function asMeta(val: Prisma.JsonValue | null): Record<string, unknown> {
  if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return {};
}

function toFcmToken(row: FcmTokenRow): FcmTokenData {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    fcm_token: row.fcm_token,
    device_type: (row.nen_tang ? DB_TO_PLATFORM[row.nen_tang] : undefined) ?? 'web',
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

function toNotification(row: NotificationRow): NotificationData {
  const meta = asMeta(row.du_lieu);
  const metaType = typeof meta.type === 'string' ? meta.type : row.category;
  const avatar = typeof meta.avatar === 'string' ? meta.avatar : null;
  const referenceId =
    typeof meta.reference_id === 'string'
      ? meta.reference_id
      : typeof meta.reference_id === 'number'
        ? String(meta.reference_id)
        : null;
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    title: row.title,
    body: row.body ?? '',
    type: metaType,
    avatar,
    reference_id: referenceId,
    is_read: row.read_at ? '1' : '0',
    created_at: row.created_at.toISOString(),
    updated_at: (row.read_at ?? row.created_at).toISOString(),
  };
}

@Injectable()
export class NotificationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  private async resolveAccountId(
    db: Prisma.TransactionClient,
    userId: number,
  ): Promise<bigint | null> {
    const rows = await db.$queryRaw<{ ma_tai_khoan: bigint }[]>`
      SELECT ma_tai_khoan
      FROM taikhoan
      WHERE ma_nguoi = ${toDbId(userId)}
      ORDER BY trang_thai_hoat_dong DESC, ma_tai_khoan ASC
      LIMIT 1
    `;
    return rows[0]?.ma_tai_khoan ?? null;
  }

  async upsertFcmToken(
    userId: number,
    fcmToken: string,
    deviceType: DeviceType,
  ): Promise<FcmTokenData> {
    return this.prisma.db.$transaction(async (tx) => {
      const accountId = await this.resolveAccountId(tx, userId);
      if (!accountId) throw new AppException('9102');

      const platform = PLATFORM_TO_DB[deviceType];
      const [reg] = await tx.$queryRaw<{ id: bigint }[]>`
        SELECT fn_dang_ky_thiet_bi(
          ${accountId},
          ${APP_CODE},
          'FCM',
          ${fcmToken},
          ${platform},
          NULL::bigint,
          NULL::jsonb
        ) AS id
      `;
      const deviceId = reg?.id;
      if (!deviceId) throw new AppException('9102');

      await tx.$executeRaw`
        UPDATE thietbinhanthongbao
        SET thoi_diem_vo_hieu = clock_timestamp(),
            ly_do_vo_hieu = 'TOKEN_HET_HIEU_LUC'
        WHERE ma_thiet_bi IN (
          SELECT ma_thiet_bi
          FROM thietbinhanthongbao
          WHERE ma_tai_khoan = ${accountId}
            AND thoi_diem_vo_hieu IS NULL
          ORDER BY thoi_diem_cap_nhat DESC, ma_thiet_bi DESC
          OFFSET ${MAX_TOKENS_PER_USER}
        )
      `;

      const [row] = await tx.$queryRaw<FcmTokenRow[]>`
        SELECT
          tb.ma_thiet_bi AS id,
          t.ma_nguoi AS user_id,
          tb.token AS fcm_token,
          tb.nen_tang,
          tb.thoi_diem_tao AS created_at,
          tb.thoi_diem_cap_nhat AS updated_at
        FROM thietbinhanthongbao tb
        JOIN taikhoan t ON t.ma_tai_khoan = tb.ma_tai_khoan
        WHERE tb.ma_thiet_bi = ${deviceId}
      `;
      return toFcmToken(row!);
    });
  }

  async listByUser(
    userId: number,
    page: number,
    limit: number,
  ): Promise<{ items: NotificationData[]; total: number }> {
    const offset = (page - 1) * limit;
    const personId = toDbId(userId);
    const [rows, countRows] = await Promise.all([
      this.prisma.db.$queryRaw<NotificationRow[]>`
        SELECT
          tb.ma_thong_bao AS id,
          tb.ma_tai_khoan AS account_id,
          t.ma_nguoi AS user_id,
          tb.tieu_de AS title,
          tb.noi_dung AS body,
          tb.ma_loai_thong_bao AS category,
          tb.du_lieu,
          tb.thoi_diem_doc AS read_at,
          tb.thoi_diem_tao AS created_at
        FROM thongbao tb
        JOIN taikhoan t ON t.ma_tai_khoan = tb.ma_tai_khoan
        WHERE t.ma_nguoi = ${personId}
          AND tb.thoi_diem_xoa IS NULL
        ORDER BY tb.thoi_diem_tao DESC, tb.ma_thong_bao DESC
        LIMIT ${limit} OFFSET ${offset}
      `,
      this.prisma.db.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(*)::bigint AS count
        FROM thongbao tb
        JOIN taikhoan t ON t.ma_tai_khoan = tb.ma_tai_khoan
        WHERE t.ma_nguoi = ${personId}
          AND tb.thoi_diem_xoa IS NULL
      `,
    ]);
    return {
      items: rows.map(toNotification),
      total: Number(countRows[0]?.count ?? 0),
    };
  }

  async findById(id: number): Promise<(NotificationData & { ownerId: number }) | null> {
    const rows = await this.prisma.db.$queryRaw<NotificationRow[]>`
      SELECT
        tb.ma_thong_bao AS id,
        tb.ma_tai_khoan AS account_id,
        t.ma_nguoi AS user_id,
        tb.tieu_de AS title,
        tb.noi_dung AS body,
        tb.ma_loai_thong_bao AS category,
        tb.du_lieu,
        tb.thoi_diem_doc AS read_at,
        tb.thoi_diem_tao AS created_at
      FROM thongbao tb
      JOIN taikhoan t ON t.ma_tai_khoan = tb.ma_tai_khoan
      WHERE tb.ma_thong_bao = ${toDbId(id)}
        AND tb.thoi_diem_xoa IS NULL
      LIMIT 1
    `;
    const row = rows[0];
    if (!row) return null;
    return { ...toNotification(row), ownerId: fromDbId(row.user_id) };
  }

  async markRead(id: number): Promise<NotificationData | null> {
    return this.prisma.db.$transaction(async (tx) => {
      const targetId = toDbId(id);
      const [found] = await tx.$queryRaw<{ ma_tai_khoan: bigint }[]>`
        SELECT ma_tai_khoan
        FROM thongbao
        WHERE ma_thong_bao = ${targetId}
          AND thoi_diem_xoa IS NULL
        LIMIT 1
      `;
      if (!found) return null;
      await tx.$executeRaw`SELECT fn_danh_dau_da_doc(${targetId}, ${found.ma_tai_khoan})`;
      const [row] = await tx.$queryRaw<NotificationRow[]>`
        SELECT
          tb.ma_thong_bao AS id,
          tb.ma_tai_khoan AS account_id,
          t.ma_nguoi AS user_id,
          tb.tieu_de AS title,
          tb.noi_dung AS body,
          tb.ma_loai_thong_bao AS category,
          tb.du_lieu,
          tb.thoi_diem_doc AS read_at,
          tb.thoi_diem_tao AS created_at
        FROM thongbao tb
        JOIN taikhoan t ON t.ma_tai_khoan = tb.ma_tai_khoan
        WHERE tb.ma_thong_bao = ${targetId}
          AND tb.thoi_diem_xoa IS NULL
        LIMIT 1
      `;
      return row ? toNotification(row) : null;
    });
  }

  async deleteById(id: number): Promise<void> {
    await this.prisma.db.$transaction(async (tx) => {
      const targetId = toDbId(id);
      const [found] = await tx.$queryRaw<{ ma_tai_khoan: bigint }[]>`
        SELECT ma_tai_khoan
        FROM thongbao
        WHERE ma_thong_bao = ${targetId}
          AND thoi_diem_xoa IS NULL
        LIMIT 1
      `;
      if (!found) return;
      await tx.$executeRaw`SELECT fn_xoa_thong_bao(${targetId}, ${found.ma_tai_khoan})`;
    });
  }

  async create(input: {
    userId: number;
    title: string;
    body: string;
    type: string;
    avatar?: string | null;
    referenceId?: string | null;
  }): Promise<NotificationData> {
    return this.prisma.db.$transaction(async (tx) => {
      const accountId = await this.resolveAccountId(tx, input.userId);
      if (!accountId) throw new AppException('9102');
      const category = TYPE_TO_CATEGORY[input.type] ?? 'HE_THONG';
      const meta = JSON.stringify({
        type: input.type,
        avatar: input.avatar ?? null,
        reference_id: input.referenceId ?? null,
      });
      const rows = await tx.$queryRaw<NotificationRow[]>`
        INSERT INTO thongbao (
          ma_tai_khoan,
          ma_loai_thong_bao,
          ma_ung_dung,
          tieu_de,
          noi_dung,
          du_lieu
        )
        VALUES (
          ${accountId},
          ${category},
          ${APP_CODE},
          ${input.title},
          ${input.body},
          ${meta}::jsonb
        )
        RETURNING
          ma_thong_bao AS id,
          ma_tai_khoan AS account_id,
          ${toDbId(input.userId)}::bigint AS user_id,
          tieu_de AS title,
          noi_dung AS body,
          ma_loai_thong_bao AS category,
          du_lieu,
          thoi_diem_doc AS read_at,
          thoi_diem_tao AS created_at
      `;
      return toNotification(rows[0]!);
    });
  }
}
