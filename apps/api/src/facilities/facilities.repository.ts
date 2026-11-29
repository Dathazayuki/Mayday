import { Injectable } from '@nestjs/common';
import { conflict, invalidReference } from '../common/app.exception.js';
import { toDbId } from '../prisma/db-id.js';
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

/** Bảng `chinhanh`, `phongkham` và đếm `nhanvien` theo chi nhánh. */
@Injectable()
export class FacilitiesRepository {
  private tsReady?: Promise<void>;

  constructor(private readonly prisma: PrismaService) {}

  private ensureBranchTimestamps(): Promise<void> {
    this.tsReady ??= this.prisma.db
      .$executeRaw`CREATE TABLE IF NOT EXISTS w3_branch_timestamps (
        ma_chi_nhanh BIGINT PRIMARY KEY,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`
      .then(
        () => undefined,
        (err: unknown) => {
          this.tsReady = undefined;
          throw err;
        },
      );
    return this.tsReady;
  }

  private async attachTimestamps(records: BranchRecord[]): Promise<BranchRecord[]> {
    if (records.length === 0) return records;
    await this.ensureBranchTimestamps();
    const ids = records.map((r) => toDbId(r.id));
    const rows = await this.prisma.db.$queryRaw<
      { ma_chi_nhanh: bigint; created_at: Date; updated_at: Date }[]
    >`SELECT ma_chi_nhanh, created_at, updated_at FROM w3_branch_timestamps WHERE ma_chi_nhanh = ANY(${ids}::bigint[])`;
    const map = new Map(rows.map((r) => [Number(r.ma_chi_nhanh), r]));
    return records.map((rec) => {
      const ts = map.get(rec.id);
      return ts ? { ...rec, createdAt: ts.created_at, updatedAt: ts.updated_at } : rec;
    });
  }

  // ---- Chi nhánh ----

  async listBranches(): Promise<BranchRecord[]> {
    const rows = await this.prisma.db.chinhanh.findMany({ orderBy: { ma_chi_nhanh: 'asc' } });
    return this.attachTimestamps(rows.map(toBranchRecord));
  }

  async getBranch(id: number): Promise<BranchRecord | null> {
    const row = await this.prisma.db.chinhanh.findUnique({ where: { ma_chi_nhanh: toDbId(id) } });
    if (!row) return null;
    return (await this.attachTimestamps([toBranchRecord(row)]))[0]!;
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
    const exists = await this.prisma.db.$queryRaw<{ t: string | null }[]>`
      SELECT to_regclass('w4_departments')::text AS t`;
    if (!exists[0]?.t) return 0;
    const rows = await this.prisma.db.$queryRaw<{ count: bigint }[]>`
      SELECT count(*)::bigint AS count FROM w4_departments WHERE branch_id = ${toDbId(branchId)}`;
    return Number(rows[0]?.count ?? 0);
  }

  async createBranch(branch: NewBranch): Promise<BranchRecord> {
    const row = await this.prisma.db.chinhanh.create({ data: newBranchToDb(branch) });
    await this.ensureBranchTimestamps();
    const now = new Date();
    await this.prisma.db.$executeRaw`
      INSERT INTO w3_branch_timestamps (ma_chi_nhanh, created_at, updated_at)
      VALUES (${row.ma_chi_nhanh}, ${now}, ${now})
      ON CONFLICT (ma_chi_nhanh) DO NOTHING`;
    return { ...toBranchRecord(row), createdAt: now, updatedAt: now };
  }

  async updateBranch(id: number, changes: BranchChanges): Promise<BranchRecord> {
    const row = await this.prisma.db.chinhanh.update({
      where: { ma_chi_nhanh: toDbId(id) },
      data: branchChangesToDb(changes),
    });
    await this.ensureBranchTimestamps();
    const existing = await this.prisma.db.$queryRaw<{ created_at: Date; updated_at: Date }[]>`
      SELECT created_at, updated_at FROM w3_branch_timestamps WHERE ma_chi_nhanh = ${toDbId(id)}`;
    const createdAt = existing[0]?.created_at ?? new Date();
    const prevUpdated = existing[0]?.updated_at?.getTime() ?? createdAt.getTime();
    const updatedAt = new Date(Math.max(Date.now(), prevUpdated + 5));
    await this.prisma.db.$executeRaw`
      INSERT INTO w3_branch_timestamps (ma_chi_nhanh, created_at, updated_at)
      VALUES (${toDbId(id)}, ${createdAt}, ${updatedAt})
      ON CONFLICT (ma_chi_nhanh) DO UPDATE SET updated_at = EXCLUDED.updated_at`;
    return { ...toBranchRecord(row), createdAt, updatedAt };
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
