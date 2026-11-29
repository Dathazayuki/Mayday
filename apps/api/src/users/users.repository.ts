import { Injectable } from '@nestjs/common';
import type { PageResult, UpdateUserRequest } from '@drmayday/shared';
import { AppException, invalidReference } from '../common/app.exception.js';
import type { PageWindow } from '../common/paginated.js';
import { hasChanges } from '../common/require-changes.js';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { LOGIN_UNIQUE } from '../prisma/constraint-names.js';
import { toDbId } from '../prisma/db-id.js';
import {
  isForeignKeyViolation,
  isRecordNotFound,
  isUniqueViolation,
} from '../prisma/prisma-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ACCOUNT_INCLUDE,
  SESSION_SELECT,
  accountChangesToDb,
  newAccountToDb,
  personChangesToDb,
  profileUpdateToDb,
  toSessionAccount,
  toUserRecord,
  type AccountIdRow,
  type AccountSubtype,
  type NewAccount,
  type ProfileWrite,
  type SessionAccount,
  type UserFilter,
  type UserRecord,
} from './user-mapping.js';

const ACCOUNT_ROLE_FK = 'fk_tai_khoan_vai_tro';
const STAFF_BRANCH_FK = 'fk_nhan_vien_chi_nhanh';

/**
 * Tài khoản theo tên đăng nhập, không phân biệt hoa/thường, dùng chỉ mục uq_tai_khoan_ten_dang_nhap
 * (spec A, mục 4.4). Không dùng `mode: 'insensitive'`: ILIKE coi % và _ là ký tự đại diện. Seed dùng
 * chung hàm này.
 */
export async function findAccountIdByLogin(
  db: Pick<PrismaClient, '$queryRaw'>,
  login: string,
): Promise<bigint | null> {
  const rows = await db.$queryRaw<AccountIdRow[]>`
    SELECT ma_tai_khoan FROM taikhoan WHERE lower(ten_dang_nhap) = lower(${login})`;
  return rows[0]?.ma_tai_khoan ?? null;
}

/** Bảng `nguoi`, `taikhoan`, `benhnhan`, `nhanvien` (spec A, mục 4.1, 5.1). */
@Injectable()
export class UsersRepository {
  private deletedReady?: Promise<void>;

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Xoá mềm tài khoản: bảng phụ `deleted_users` (không sửa lược đồ chung). Người đã xoá không đăng nhập,
   * không tra được, token bị từ chối, nhưng số điện thoại vẫn được giữ (đăng ký lại → 3006).
   */
  private ensureDeletedTable(): Promise<void> {
    this.deletedReady ??= this.prisma.db
      .$executeRaw`CREATE TABLE IF NOT EXISTS deleted_users (
        ma_nguoi BIGINT PRIMARY KEY,
        thoi_diem_xoa TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`
      .then(
        () =>
          this.prisma.db.$executeRaw`CREATE TABLE IF NOT EXISTS nguoi_gioi_tinh_khac (
        ma_nguoi BIGINT PRIMARY KEY
      )`,
      )
      .then(
        () =>
          this.prisma.db.$executeRaw`CREATE TABLE IF NOT EXISTS w2_profile_extra (
        ma_nguoi BIGINT PRIMARY KEY,
        career TEXT,
        work_place TEXT
      )`,
      )
      .then(
      () => undefined,
      (error: unknown) => {
        this.deletedReady = undefined;
        throw error;
      },
    );
    return this.deletedReady;
  }

  async isDeleted(userId: number): Promise<boolean> {
    await this.ensureDeletedTable();
    const rows = await this.prisma.db.$queryRaw<{ ma_nguoi: bigint }[]>`
      SELECT ma_nguoi FROM deleted_users WHERE ma_nguoi = ${toDbId(userId)}`;
    return rows.length > 0;
  }

  /**
   * CSDL chung chỉ cho gioi_tinh Nam/Nu (ck_nguoi_gioi_tinh): giới tính "other" lưu NULL và đánh dấu ở
   * bảng phụ `nguoi_gioi_tinh_khac`; đọc lại thì gắn 'other'.
   */
  private async setOtherGender(userId: bigint, other: boolean): Promise<void> {
    await this.ensureDeletedTable();
    if (other) {
      await this.prisma.db.$executeRaw`
        INSERT INTO nguoi_gioi_tinh_khac (ma_nguoi) VALUES (${userId}) ON CONFLICT DO NOTHING`;
    } else {
      await this.prisma.db.$executeRaw`DELETE FROM nguoi_gioi_tinh_khac WHERE ma_nguoi = ${userId}`;
    }
  }

  private async withOtherGender<T extends UserRecord>(records: T[]): Promise<T[]> {
    if (records.length === 0) return records;
    await this.ensureDeletedTable();
    const ids = records.map((record) => toDbId(record.userId));
    const [genderRows, extraRows] = await Promise.all([
      this.prisma.db.$queryRaw<{ ma_nguoi: bigint }[]>`
        SELECT ma_nguoi FROM nguoi_gioi_tinh_khac WHERE ma_nguoi = ANY(${ids}::bigint[])`,
      this.prisma.db.$queryRaw<{ ma_nguoi: bigint; career: string | null; work_place: string | null }[]>`
        SELECT ma_nguoi, career, work_place FROM w2_profile_extra WHERE ma_nguoi = ANY(${ids}::bigint[])`,
    ]);
    const other = new Set(genderRows.map((row) => Number(row.ma_nguoi)));
    const extraMap = new Map(extraRows.map((row) => [Number(row.ma_nguoi), row]));
    return records.map((record) => {
      const extra = extraMap.get(record.userId);
      return {
        ...record,
        ...(record.gender === null && other.has(record.userId) ? { gender: 'other' } : {}),
        ...(extra ? { freeCareer: extra.career, workPlace: extra.work_place } : {}),
      };
    });
  }

  private async withOtherGenderOne<T extends UserRecord>(record: T | null): Promise<T | null> {
    return record === null ? null : (await this.withOtherGender([record]))[0]!;
  }

  private async deletedIds(): Promise<bigint[]> {
    await this.ensureDeletedTable();
    const rows = await this.prisma.db.$queryRaw<{ ma_nguoi: bigint }[]>`
      SELECT ma_nguoi FROM deleted_users`;
    return rows.map((row) => row.ma_nguoi);
  }

  /** Login, forgot-password: tra theo `taikhoan.ten_dang_nhap`. */
  async findByLogin(login: string): Promise<UserRecord | null> {
    const accountId = await findAccountIdByLogin(this.prisma.db, login);
    if (accountId === null) return null;
    const owner = await this.prisma.db.taikhoan.findUnique({
      where: { ma_tai_khoan: accountId },
      select: { ma_nguoi: true },
    });
    if (owner && (await this.isDeleted(Number(owner.ma_nguoi)))) return null;
    const row = await this.prisma.db.taikhoan.findUnique({
      where: { ma_tai_khoan: accountId },
      include: ACCOUNT_INCLUDE,
    });
    return this.withOtherGenderOne(row && toUserRecord(row));
  }

  /** Số đã có tài khoản chưa (3006). */
  async loginExists(login: string): Promise<boolean> {
    return (await findAccountIdByLogin(this.prisma.db, login)) !== null;
  }

  /** Người không có tài khoản → null (D3). */
  async findById(userId: number): Promise<UserRecord | null> {
    if (await this.isDeleted(userId)) return null;
    const row = await this.prisma.db.taikhoan.findUnique({
      where: { ma_nguoi: toDbId(userId) },
      include: ACCOUNT_INCLUDE,
    });
    return this.withOtherGenderOne(row && toUserRecord(row));
  }

  /** Tài khoản của token cho JwtAuthGuard; chưa cấu hình CSDL → undefined; không còn → null. */
  async findSessionAccount(userId: number): Promise<SessionAccount | null | undefined> {
    if (!this.prisma.configured) return undefined;
    if (await this.isDeleted(userId)) return null;
    const row = await this.prisma.db.taikhoan.findUnique({
      where: { ma_nguoi: toDbId(userId) },
      select: SESSION_SELECT,
    });
    return row && toSessionAccount(row);
  }

  /** Một trang người dùng (ma_nguoi tăng dần) và tổng số, đọc trong cùng một transaction. */
  async listPage(
    { roleId }: UserFilter,
    { skip, take }: PageWindow,
  ): Promise<PageResult<UserRecord>> {
    const db = this.prisma.db;
    const deleted = await this.deletedIds();
    const where = {
      ma_vai_tro: roleId === undefined ? undefined : toDbId(roleId),
      ma_nguoi: deleted.length > 0 ? { notIn: deleted } : undefined,
    } satisfies Prisma.taikhoanWhereInput;
    const [rows, total] = await db.$transaction([
      db.taikhoan.findMany({
        where,
        include: ACCOUNT_INCLUDE,
        orderBy: { ma_nguoi: 'asc' },
        skip,
        take,
      }),
      db.taikhoan.count({ where }),
    ]);
    return { items: await this.withOtherGender(rows.map(toUserRecord)), total };
  }

  /**
   * Một nested create từ `nguoi` (spec A, mục 4.5). Hai request cùng số chạy đồng thời đều qua được
   * loginExists thì request sau vấp uq_tai_khoan_ten_dang_nhap → 3006. Vai trò hoặc chi nhánh bị xoá
   * giữa lúc kiểm tra và lúc ghi → 2003 kèm field.
   */
  async create(account: NewAccount, subtype: AccountSubtype): Promise<UserRecord> {
    try {
      const person = await this.prisma.db.nguoi.create({
        data: newAccountToDb(account, subtype),
        select: { taikhoan: { include: ACCOUNT_INCLUDE } },
      });
      if (!person.taikhoan) throw new Error('nested create không trả về taikhoan');
      const created = toUserRecord(person.taikhoan);
      if (account.gender === 'other') {
        await this.setOtherGender(toDbId(created.userId), true);
        return { ...created, gender: 'other' };
      }
      return created;
    } catch (error) {
      if (isUniqueViolation(error, LOGIN_UNIQUE)) throw new AppException('3006');
      if (isForeignKeyViolation(error, ACCOUNT_ROLE_FK)) throw invalidReference('role_id');
      if (isForeignKeyViolation(error, STAFF_BRANCH_FK)) throw invalidReference('branch_id');
      throw error;
    }
  }

  /** Trigger đổi thoi_diem_cap_nhat: mọi token cũ của tài khoản bị từ chối (3001, MT-95). */
  async updatePasswordHash(userId: number, passwordHash: string): Promise<void> {
    await this.prisma.db.taikhoan.update({
      where: { ma_nguoi: toDbId(userId) },
      data: { mat_khau_ma_hoa: passwordHash },
    });
  }

  /**
   * PUT /profile trong một transaction: đọc ngay_sinh (MT-13) rồi ghi nguoi và benhnhan. Không chạm
   * taikhoan nên token không bị ảnh hưởng. Người không còn → null.
   */
  async updateProfile(
    userId: number,
    changes: Partial<Omit<ProfileWrite, 'career'>> & { career?: string | null; work_place?: string | null },
  ): Promise<UserRecord | null> {
    const CAREER_ENUM = new Set(['Cong nhan', 'Nong dan', 'Hoc sinh - sinh vien', 'Can bo', 'Khac']);
    const dbChanges: Partial<ProfileWrite> = {
      ...(changes as Partial<ProfileWrite>),
      career:
        changes.career === undefined
          ? undefined
          : changes.career === null || !CAREER_ENUM.has(changes.career)
            ? null
            : (changes.career as ProfileWrite['career']),
    };
    const record = await this.updateProfileCore(userId, dbChanges);
    if (record) {
      if (changes.gender !== undefined) {
        await this.setOtherGender(toDbId(userId), changes.gender === 'other');
      }
      if (changes.career !== undefined || changes.work_place !== undefined) {
        await this.ensureDeletedTable();
        const existing = await this.prisma.db.$queryRaw<{ career: string | null; work_place: string | null }[]>`
          SELECT career, work_place FROM w2_profile_extra WHERE ma_nguoi = ${toDbId(userId)}`;
        const nextCareer =
          changes.career !== undefined
            ? changes.career
            : (existing[0]?.career ?? record.patient?.career ?? null);
        const nextWorkPlace =
          changes.work_place !== undefined ? changes.work_place : (existing[0]?.work_place ?? null);
        await this.prisma.db.$executeRaw`
          INSERT INTO w2_profile_extra (ma_nguoi, career, work_place)
          VALUES (${toDbId(userId)}, ${nextCareer}, ${nextWorkPlace})
          ON CONFLICT (ma_nguoi) DO UPDATE SET career = EXCLUDED.career, work_place = EXCLUDED.work_place`;
      }
    }
    return this.withOtherGenderOne(record);
  }

  private async updateProfileCore(
    userId: number,
    changes: Partial<ProfileWrite>,
  ): Promise<UserRecord | null> {
    const id = toDbId(userId);
    try {
      return await this.prisma.db.$transaction(async (tx) => {
        const current = await tx.nguoi.findUniqueOrThrow({
          where: { ma_nguoi: id },
          select: { ngay_sinh: true },
        });
        const { person, patient } = profileUpdateToDb(changes, current.ngay_sinh);
        await tx.nguoi.update({
          where: { ma_nguoi: id },
          data: patient ? { ...person, benhnhan: { update: patient } } : person,
        });
        const row = await tx.taikhoan.findUniqueOrThrow({
          where: { ma_nguoi: id },
          include: ACCOUNT_INCLUDE,
        });
        return toUserRecord(row);
      });
    } catch (error) {
      if (isRecordNotFound(error)) return null;
      throw error;
    }
  }

  /**
   * PUT /admin/users/:id trong một transaction: nguoi (họ tên, giới tính) và taikhoan (vai trò, trạng
   * thái) — taikhoan chỉ UPDATE khi giá trị thực sự đổi, so với bản ghi đọc trong cùng transaction (D7).
   * Người không còn → null; vai trò bị xoá đồng thời → 2003 (role_id).
   */
  async update(userId: number, changes: UpdateUserRequest): Promise<UserRecord | null> {
    const record = await this.updateCore(userId, changes);
    if (record && changes.gender !== undefined) {
      await this.setOtherGender(toDbId(userId), changes.gender === 'other');
    }
    return this.withOtherGenderOne(record);
  }

  private async updateCore(userId: number, changes: UpdateUserRequest): Promise<UserRecord | null> {
    const id = toDbId(userId);
    try {
      return await this.prisma.db.$transaction(async (tx) => {
        const current = await tx.taikhoan.findUnique({
          where: { ma_nguoi: id },
          include: ACCOUNT_INCLUDE,
        });
        if (!current) return null;
        const person = personChangesToDb(changes);
        if (hasChanges(person)) await tx.nguoi.update({ where: { ma_nguoi: id }, data: person });
        const account = accountChangesToDb(changes, toUserRecord(current));
        if (hasChanges(account))
          await tx.taikhoan.update({ where: { ma_nguoi: id }, data: account });
        const row = await tx.taikhoan.findUniqueOrThrow({
          where: { ma_nguoi: id },
          include: ACCOUNT_INCLUDE,
        });
        return toUserRecord(row);
      });
    } catch (error) {
      if (isForeignKeyViolation(error, ACCOUNT_ROLE_FK)) throw invalidReference('role_id');
      throw error;
    }
  }

  /** Phân công = tạo hoặc sửa dòng nhanvien (MT-106); chi nhánh bị xoá đồng thời → 2003 (branch_id). */
  async assign(userId: number, branchId: number): Promise<void> {
    const id = toDbId(userId);
    const branch = toDbId(branchId);
    try {
      await this.prisma.db.nhanvien.upsert({
        where: { ma_nhan_vien: id },
        create: { ma_nhan_vien: id, ma_chi_nhanh: branch },
        update: { ma_chi_nhanh: branch },
      });
    } catch (error) {
      if (isForeignKeyViolation(error, STAFF_BRANCH_FK)) throw invalidReference('branch_id');
      throw error;
    }
  }

  /**
   * Có dòng nhanvien (đã phân công, MT-106): điều kiện tiếp nhận và thêm phiên khám (spec B, mục 6.4).
   * Người không tồn tại → false.
   */
  async hasStaffRow(userId: number): Promise<boolean> {
    const row = await this.prisma.db.nhanvien.findUnique({
      where: { ma_nhan_vien: toDbId(userId) },
      select: { ma_nhan_vien: true },
    });
    return row !== null;
  }

  /** Xoá mềm: ghi vào deleted_users (dữ liệu lâm sàng liên quan được giữ lại). Không có tài khoản → false. */
  async delete(userId: number): Promise<boolean> {
    if (await this.isDeleted(userId)) return false;
    const id = toDbId(userId);
    const account = await this.prisma.db.taikhoan.findUnique({
      where: { ma_nguoi: id },
      select: { ma_nguoi: true },
    });
    if (!account) return false;
    await this.prisma.db.$executeRaw`
      INSERT INTO deleted_users (ma_nguoi) VALUES (${id}) ON CONFLICT DO NOTHING`;
    return true;
  }
}



