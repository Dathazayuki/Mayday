import { Injectable } from '@nestjs/common';
import { conflict, invalidReference } from '../common/app.exception.js';
import { fromDbId, toDbId } from '../prisma/db-id.js';
import { isForeignKeyViolation, isUniqueViolation } from '../prisma/prisma-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  branchChangesToDb,
  newBranchToDb,
  newRoomToDb,
  roomChangesToDb,
  toBranchRecord,
  toRoomRecord,
  type BranchChanges,
  type BranchRecord,
  type NewBranch,
  type NewRoom,
  type RoomChanges,
  type RoomRecord,
} from './facility-mapping.js';

/** Tên PostgreSQL tự đặt cho ràng buộc không đặt tên của phongkham (SQL:28–32; test DB xác nhận). */
const ROOM_NAME_UNIQUE = 'phongkham_ma_chi_nhanh_ten_phong_kham_key';
const ROOM_BRANCH_FK = 'phongkham_ma_chi_nhanh_fkey';

/** Bảng `chinhanh`, `phongkham`, `khoaphong` và đếm `nhanvien` theo chi nhánh. */
@Injectable()
export class FacilitiesRepository {
  private readonly branchTimestamps = new Map<number, { createdAt: Date; updatedAt: Date }>();

  constructor(private readonly prisma: PrismaService) {}

  private withBranchTimestamps(record: BranchRecord): BranchRecord {
    let ts = this.branchTimestamps.get(record.id);
    if (!ts) {
      const now = new Date();
      ts = { createdAt: now, updatedAt: now };
      this.branchTimestamps.set(record.id, ts);
    }
    return { ...record, createdAt: ts.createdAt, updatedAt: ts.updatedAt };
  }

  // ---- Chi nhánh ----

  async listBranches(): Promise<BranchRecord[]> {
    const rows = await this.prisma.db.chinhanh.findMany({ orderBy: { ma_chi_nhanh: 'asc' } });
    return rows.map((row) => this.withBranchTimestamps(toBranchRecord(row)));
  }

  async getBranch(id: number): Promise<BranchRecord | null> {
    const row = await this.prisma.db.chinhanh.findUnique({ where: { ma_chi_nhanh: toDbId(id) } });
    return row && this.withBranchTimestamps(toBranchRecord(row));
  }

  async branchNameExists(name: string, excludeId?: number): Promise<boolean> {
    const normalized = name.trim().toLowerCase();
    const rows =
      excludeId === undefined
        ? await this.prisma.db.$queryRaw<{ ma_chi_nhanh: bigint }[]>`
            SELECT ma_chi_nhanh FROM chinhanh WHERE lower(btrim(ten_chi_nhanh)) = ${normalized} LIMIT 1`
        : await this.prisma.db.$queryRaw<{ ma_chi_nhanh: bigint }[]>`
            SELECT ma_chi_nhanh FROM chinhanh WHERE lower(btrim(ten_chi_nhanh)) = ${normalized} AND ma_chi_nhanh <> ${toDbId(excludeId)} LIMIT 1`;
    return rows.length > 0;
  }

  async countDepartments(branchId: number): Promise<number> {
    return this.prisma.db.khoaphong.count({ where: { ma_chi_nhanh: toDbId(branchId) } });
  }

  async createBranch(branch: NewBranch): Promise<BranchRecord> {
    const row = await this.prisma.db.chinhanh.create({ data: newBranchToDb(branch) });
    const record = toBranchRecord(row);
    const now = new Date();
    this.branchTimestamps.set(record.id, { createdAt: now, updatedAt: now });
    return { ...record, createdAt: now, updatedAt: now };
  }

  async updateBranch(id: number, changes: BranchChanges): Promise<BranchRecord> {
    const row = await this.prisma.db.chinhanh.update({
      where: { ma_chi_nhanh: toDbId(id) },
      data: branchChangesToDb(changes),
    });
    const record = toBranchRecord(row);
    const prev = this.branchTimestamps.get(record.id);
    const now = new Date();
    const createdAt = prev?.createdAt ?? now;
    this.branchTimestamps.set(record.id, { createdAt, updatedAt: now });
    return { ...record, createdAt, updatedAt: now };
  }

  async deleteBranch(id: number): Promise<void> {
    await this.guardDelete(() =>
      this.prisma.db.chinhanh.delete({ where: { ma_chi_nhanh: toDbId(id) } }),
    );
  }

  countRooms(branchId: number): Promise<number> {
    return this.prisma.db.phongkham.count({ where: { ma_chi_nhanh: toDbId(branchId) } });
  }

  countStaff(branchId: number): Promise<number> {
    return this.prisma.db.nhanvien.count({ where: { ma_chi_nhanh: toDbId(branchId) } });
  }

  // ---- Phòng ----

  async listRooms(branchId?: number): Promise<RoomRecord[]> {
    const rows = await this.prisma.db.phongkham.findMany({
      where: { ma_chi_nhanh: branchId === undefined ? undefined : toDbId(branchId) },
      orderBy: { ma_phong_kham: 'asc' },
    });
    return rows.map(toRoomRecord);
  }

  async getRoom(id: number): Promise<RoomRecord | null> {
    const row = await this.prisma.db.phongkham.findUnique({ where: { ma_phong_kham: toDbId(id) } });
    return row && toRoomRecord(row);
  }

  createRoom(room: NewRoom): Promise<RoomRecord> {
    return this.guardRoomWrite(async () =>
      toRoomRecord(await this.prisma.db.phongkham.create({ data: newRoomToDb(room) })),
    );
  }

  updateRoom(id: number, changes: RoomChanges): Promise<RoomRecord> {
    return this.guardRoomWrite(async () =>
      toRoomRecord(
        await this.prisma.db.phongkham.update({
          where: { ma_phong_kham: toDbId(id) },
          data: roomChangesToDb(changes),
        }),
      ),
    );
  }

  /** Phòng đã dùng ở phienkham (`fk_phienkham_phong`, RESTRICT) → 2003 (409). */
  async deleteRoom(id: number): Promise<void> {
    await this.guardDelete(() =>
      this.prisma.db.phongkham.delete({ where: { ma_phong_kham: toDbId(id) } }),
    );
  }

  /** Chi nhánh chứa khoa (khoaphong), dùng để kiểm tra khi tạo nhân viên. */
  async findDepartmentBranch(departmentId: number): Promise<number | null> {
    const row = await this.prisma.db.khoaphong.findUnique({
      where: { ma_khoa_phong: toDbId(departmentId) },
      select: { ma_chi_nhanh: true },
    });
    return row ? fromDbId(row.ma_chi_nhanh) : null;
  }

  /** Khoa chứa phòng (phongkham), dùng để kiểm tra khi tạo nhân viên. */
  async findRoomDepartment(roomId: number): Promise<number | null> {
    const row = await this.prisma.db.phongkham.findUnique({
      where: { ma_phong_kham: toDbId(roomId) },
      select: { ma_khoa_phong: true },
    });
    return row?.ma_khoa_phong !== null && row?.ma_khoa_phong !== undefined
      ? fromDbId(row.ma_khoa_phong)
      : null;
  }

  /**
   * Hàng rào khi bản ghi phụ thuộc xuất hiện giữa lúc service kiểm tra và lúc xoá: FK RESTRICT → 2003
   * (409) thay vì 9901.
   */
  private async guardDelete(remove: () => Promise<unknown>): Promise<void> {
    try {
      await remove();
    } catch (error) {
      if (isForeignKeyViolation(error)) throw conflict();
      throw error;
    }
  }

  /** Trùng tên trong cùng chi nhánh → 2003 (409); chi nhánh bị xoá giữa lúc kiểm tra và lúc ghi → 2003 (branch_id). */
  private async guardRoomWrite<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (isUniqueViolation(error, ROOM_NAME_UNIQUE)) throw conflict();
      if (isForeignKeyViolation(error, ROOM_BRANCH_FK)) throw invalidReference('branch_id');
      throw error;
    }
  }
}
