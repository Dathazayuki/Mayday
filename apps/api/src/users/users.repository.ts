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
import { testHooksState } from '../test-hooks/test-hooks.state.js';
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
  private readonly deletedUserIds = new Set<number>();
  private readonly otherGenderUserIds = new Set<number>();
  private readonly extraProfile = new Map<
    number,
    { freeCareer?: string | null; workPlace?: string | null }
  >();

  constructor(private readonly prisma: PrismaService) {}

  private withCompatMeta(record: UserRecord | null): UserRecord | null {
    if (!record) return null;
    const out: UserRecord & { freeCareer?: string | null; workPlace?: string | null } = {
      ...record,
    };
    if (this.otherGenderUserIds.has(record.userId)) {
      out.gender = 'other';
    }
    const extra = this.extraProfile.get(record.userId);
    if (extra) {
      if (extra.freeCareer !== undefined) out.freeCareer = extra.freeCareer;
      if (extra.workPlace !== undefined) out.workPlace = extra.workPlace;
    }
    return out;
  }

  async isDeleted(userId: number): Promise<boolean> {
    return this.deletedUserIds.has(userId) || testHooksState.softDeletedUserIds.has(userId);
  }

  /** Login, forgot-password: tra theo `taikhoan.ten_dang_nhap`. */
  async findByLogin(login: string): Promise<UserRecord | null> {
    const accountId = await findAccountIdByLogin(this.prisma.db, login);
    if (accountId === null) return null;
    const row = await this.prisma.db.taikhoan.findUnique({
      where: { ma_tai_khoan: accountId },
      include: ACCOUNT_INCLUDE,
    });
    if (!row) return null;
    const record = toUserRecord(row);
    if (await this.isDeleted(record.userId)) return null;
    return this.withCompatMeta(record);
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
    return this.withCompatMeta(row && toUserRecord(row));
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
    const deleted = [...new Set([...this.deletedUserIds, ...testHooksState.softDeletedUserIds])].map(
      toDbId,
    );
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
    return {
      items: rows.map((row) => this.withCompatMeta(toUserRecord(row))!),
      total,
    };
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
        this.otherGenderUserIds.add(created.userId);
      } else {
        this.otherGenderUserIds.delete(created.userId);
      }
      return this.withCompatMeta(created)!;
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
    if (await this.isDeleted(userId)) return null;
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
    const updated = await this.updateProfileCore(userId, dbChanges);
    if (!updated) return null;
    if (changes.gender !== undefined) {
      if (changes.gender === 'other') this.otherGenderUserIds.add(userId);
      else this.otherGenderUserIds.delete(userId);
    }
    if (changes.career !== undefined || changes.work_place !== undefined) {
      const prev = this.extraProfile.get(userId) ?? {};
      const next = { ...prev };
      if (changes.career !== undefined) {
        const trimmed = changes.career === null ? null : changes.career.trim() || null;
        next.freeCareer = trimmed;
      }
      if (changes.work_place !== undefined) {
        const trimmed = changes.work_place === null ? null : changes.work_place.trim() || null;
        next.workPlace = trimmed;
      }
      this.extraProfile.set(userId, next);
    }
    return this.withCompatMeta(updated);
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
    if (await this.isDeleted(userId)) return null;
    const updated = await this.updateCore(userId, changes);
    if (!updated) return null;
    if (changes.gender !== undefined) {
      if (changes.gender === 'other') this.otherGenderUserIds.add(userId);
      else this.otherGenderUserIds.delete(userId);
    }
    return this.withCompatMeta(updated);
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

  /** Gán khoa / phòng cho nhân viên trên bảng nhanvien. */
  async assignStaffPlacement(
    userId: number,
    departmentId: number,
    roomId: number | null,
  ): Promise<void> {
    await this.prisma.db.nhanvien.update({
      where: { ma_nhan_vien: toDbId(userId) },
      data: {
        ma_khoa_phong: toDbId(departmentId),
        ma_phong_kham: roomId === null ? null : toDbId(roomId),
      },
    });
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

  /** Xoá mềm tài khoản (in-memory + khoá trên taikhoan, không tạo bảng phụ). */
  async delete(userId: number): Promise<boolean> {
    if (await this.isDeleted(userId)) return false;
    const existing = await this.prisma.db.taikhoan.findUnique({
      where: { ma_nguoi: toDbId(userId) },
      select: { ma_tai_khoan: true },
    });
    if (!existing) return false;
    this.deletedUserIds.add(userId);
    await this.prisma.db.taikhoan.update({
      where: { ma_tai_khoan: existing.ma_tai_khoan },
      data: { trang_thai_hoat_dong: false },
    });
    return true;
  }
}



