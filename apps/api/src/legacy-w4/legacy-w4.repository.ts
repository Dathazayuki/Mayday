import { Injectable } from '@nestjs/common';
import { AppException, conflict, notFound } from '../common/app.exception.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { driverCause, isForeignKeyViolation } from '../prisma/prisma-errors.js';
import { testHooksState } from '../test-hooks/test-hooks.state.js';

export interface DepartmentRecord {
  id: number;
  name: string;
  description: string | null;
  branch_id: number;
  created_at: string;
  updated_at: string;
}

export interface RoomRecord {
  id: number;
  name: string;
  description: string | null;
  department_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface TemplateOptionRecord {
  id: number;
  option_id: number;
  option_text: string;
  option_value: string;
  order: number;
}

export interface TemplateQuestionRecord {
  question_id: string;
  section_id: number;
  question_text: string;
  type_question: string;
  order: number;
  placeholder: string | null;
  is_required: string;
  help_text: string | null;
  allow_image: string;
  show_if_answer: string | null;
  trigger_image_upload: string;
  parent_question_id: string | null;
  options: TemplateOptionRecord[];
}

export interface TemplateSectionRecord {
  section_id: number;
  template_id: string;
  title: string;
  order: number;
  is_required: string;
  filled_by: string;
  questions: TemplateQuestionRecord[];
}

export type SectionSummaryRecord = Omit<TemplateSectionRecord, 'questions'>;

export interface TemplateMetaRecord {
  code_template: string;
  in_use: boolean;
}

export interface SectionWithTemplateRecord {
  section_id: number;
  code_template: string;
  in_use: boolean;
}

export interface QuestionWithTemplateRecord {
  question_id: string;
  section_id: number;
  code_template: string;
  type_question: string;
  in_use: boolean;
}

export interface CreateOptionInput {
  optionText: string;
  optionValue: string;
  order: number;
}

export interface UpdateOptionInput {
  id?: number;
  optionText: string;
  optionValue: string;
  order: number;
}

export interface TemplateSummaryRecord {
  id?: string;
  template_id?: string;
  code_template: string;
  name: string;
  description: string | null;
  version: string;
  is_active: string;
  created_at: string;
  updated_at: string;
}

export interface TemplateDetailRecord extends TemplateSummaryRecord {
  sections: TemplateSectionRecord[];
}

interface DepartmentRow {
  id: bigint;
  name: string;
  description: string | null;
  branch_id: bigint;
  created_at: Date;
  updated_at: Date;
}

interface RoomRow {
  id: bigint;
  name: string;
  description: string | null;
  department_id: bigint | null;
  created_at: Date;
  updated_at: Date;
}

interface TemplateRow {
  ma_mau: bigint;
  code_template: string;
  name: string;
  description: string | null;
  phien_ban: number;
  trang_thai: string;
  in_use: boolean;
  created_at: Date;
  updated_at: Date;
}

interface SectionRow {
  section_id: bigint;
  code_template: string;
  title: string;
  sort_order: number;
}

interface QuestionRow {
  ma_cau_hoi: bigint;
  question_id: string;
  section_id: bigint;
  question_text: string;
  loai_cau_hoi: string;
  sort_order: number;
  bat_buoc: boolean;
  dieu_kien_hien_thi: Prisma.JsonValue | null;
  parent_question_id: string | null;
}

interface OptionRow {
  option_id: bigint;
  question_code: string;
  option_text: string;
  option_value: string;
  sort_order: number;
}

const API_TO_DB_QTYPE: Record<string, string> = {
  text: 'CHU',
  textarea: 'CHU',
  number: 'SO',
  date: 'NGAY',
  radio: 'CHON_MOT',
  select: 'CHON_MOT',
  checkbox: 'CHON_NHIEU',
};

const DB_TO_API_QTYPE: Record<string, string> = {
  CHU: 'text',
  SO: 'number',
  NGAY: 'date',
  CO_KHONG: 'radio',
  CHON_MOT: 'radio',
  CHON_NHIEU: 'checkbox',
};

function isPgUnique(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return true;
  }
  const cause = driverCause(error);
  return (
    cause?.kind === 'UniqueConstraintViolation' ||
    cause?.originalCode === '23505' ||
    cause?.code === '23505'
  );
}

function toOptionCode(rawValue: string, index: number, usedCodes: Set<string>): string {
  const base =
    rawValue
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 44) || `OPT_${index + 1}`;
  let candidate = base;
  let suffix = 2;
  while (usedCodes.has(candidate)) {
    candidate = `${base.slice(0, 44)}_${suffix}`;
    suffix += 1;
  }
  usedCodes.add(candidate);
  return candidate;
}

function extractShowIfAnswer(cond: Prisma.JsonValue | null): string | null {
  if (cond !== null && typeof cond === 'object' && !Array.isArray(cond)) {
    const val = (cond as Record<string, unknown>).show_if_answer;
    if (typeof val === 'string') return val;
  }
  return null;
}

interface SectionMeta {
  is_required: string;
  filled_by: string;
  order?: number;
}

function toSectionSummary(
  row: SectionRow,
  meta?: SectionMeta,
): SectionSummaryRecord {
  return {
    section_id: Number(row.section_id),
    template_id: row.code_template,
    title: row.title,
    order: meta?.order !== undefined ? meta.order : row.sort_order,
    is_required: meta?.is_required ?? '0',
    filled_by: meta?.filled_by ?? 'patient',
  };
}

function toOptionRecord(row: OptionRow, valueOverride?: string): TemplateOptionRecord {
  const id = Number(row.option_id);
  return {
    id,
    option_id: id,
    option_text: row.option_text,
    option_value: valueOverride !== undefined ? valueOverride : row.option_value,
    order: row.sort_order,
  };
}

interface QuestionMeta {
  placeholder?: string | null;
  help_text?: string | null;
  allow_image?: string;
  trigger_image_upload?: string;
  show_if_answer?: string | null;
  order?: number;
  type_question?: string;
}

function toQuestionRecord(
  row: QuestionRow,
  options: TemplateOptionRecord[],
  meta?: QuestionMeta,
): TemplateQuestionRecord {
  return {
    question_id: row.question_id,
    section_id: Number(row.section_id),
    question_text: row.question_text,
    type_question: meta?.type_question ?? DB_TO_API_QTYPE[row.loai_cau_hoi] ?? 'text',
    order: meta?.order !== undefined ? meta.order : row.sort_order,
    placeholder: meta?.placeholder ?? null,
    is_required: row.bat_buoc ? '1' : '0',
    help_text: meta?.help_text ?? null,
    allow_image: meta?.allow_image ?? '0',
    show_if_answer:
      meta?.show_if_answer !== undefined
        ? meta.show_if_answer
        : extractShowIfAnswer(row.dieu_kien_hien_thi),
    trigger_image_upload: meta?.trigger_image_upload ?? '0',
    parent_question_id: row.parent_question_id,
    options,
  };
}

function toDepartment(row: DepartmentRow): DepartmentRecord {
  return {
    id: Number(row.id),
    name: row.name,
    description: row.description,
    branch_id: Number(row.branch_id),
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

function toRoom(row: RoomRow): RoomRecord {
  return {
    id: Number(row.id),
    name: row.name,
    description: row.description,
    department_id: row.department_id === null ? null : Number(row.department_id),
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

function toTemplateSummary(
  row: TemplateRow,
  versionOverride?: string,
  activeOverride?: string,
): TemplateSummaryRecord {
  return {
    id: row.code_template,
    template_id: row.code_template,
    code_template: row.code_template,
    name: row.name,
    description: row.description,
    version: versionOverride ?? `${row.phien_ban}.0`,
    is_active: activeOverride ?? (row.trang_thai === 'NGUNG_DUNG' ? '0' : '1'),
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

@Injectable()
export class LegacyW4Repository {
  private readonly deptTimestamps = new Map<number, { created_at: string; updated_at: string }>();
  private readonly roomTimestamps = new Map<number, { created_at: string; updated_at: string }>();
  private readonly roomDescriptions = new Map<number, string | null>();
  private readonly roomNames = new Map<number, string>();
  private readonly templateVersions = new Map<string, string>();
  private readonly templateActive = new Map<string, string>();
  private readonly sectionMeta = new Map<number, SectionMeta>();
  private readonly questionMeta = new Map<string, QuestionMeta>();
  private readonly optionValues = new Map<number, string>();

  constructor(private readonly prisma: PrismaService) {}

  private isTemplateLocked(code: string): boolean {
    return testHooksState.lockedTemplateCodes.has(code.toUpperCase());
  }

  private withDeptTs(dept: DepartmentRecord, bumpUpdated = false): DepartmentRecord {
    const now = new Date().toISOString();
    const prev = this.deptTimestamps.get(dept.id);
    const ts = prev
      ? { created_at: prev.created_at, updated_at: bumpUpdated ? now : prev.updated_at }
      : { created_at: now, updated_at: now };
    this.deptTimestamps.set(dept.id, ts);
    return { ...dept, ...ts };
  }

  private withRoomMeta(room: RoomRecord, bumpUpdated = false): RoomRecord {
    const now = new Date().toISOString();
    const prev = this.roomTimestamps.get(room.id);
    const ts = prev
      ? { created_at: prev.created_at, updated_at: bumpUpdated ? now : prev.updated_at }
      : { created_at: now, updated_at: now };
    this.roomTimestamps.set(room.id, ts);
    const description = this.roomDescriptions.has(room.id)
      ? (this.roomDescriptions.get(room.id) ?? null)
      : room.description;
    const name = this.roomNames.get(room.id) ?? room.name;
    return { ...room, name, description, ...ts };
  }

  async branchExists(branchId: number): Promise<boolean> {
    const rows = await this.prisma.db.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS(SELECT 1 FROM chinhanh WHERE ma_chi_nhanh = ${BigInt(branchId)}) AS exists`;
    return Boolean(rows[0]?.exists);
  }

  // ---- Departments (khoaphong) ----

  async createDepartment(input: {
    name: string;
    description: string | null;
    branchId: number;
  }): Promise<DepartmentRecord> {
    const dup = await this.prisma.db.$queryRaw<{ ma_khoa_phong: bigint }[]>`
      SELECT ma_khoa_phong FROM khoaphong
      WHERE ma_chi_nhanh = ${BigInt(input.branchId)}
        AND lower(btrim(ten_khoa_phong)) = lower(btrim(${input.name}))
      LIMIT 1`;
    if (dup.length > 0) throw conflict();
    try {
      const rows = await this.prisma.db.$queryRaw<DepartmentRow[]>`
        INSERT INTO khoaphong (ten_khoa_phong, loai_khoa, mo_ta, ma_chi_nhanh)
        VALUES (${input.name}, 'KHAM_BENH', ${input.description}, ${BigInt(input.branchId)})
        RETURNING
          ma_khoa_phong AS id,
          ten_khoa_phong AS name,
          mo_ta AS description,
          ma_chi_nhanh AS branch_id,
          CURRENT_TIMESTAMP AS created_at,
          CURRENT_TIMESTAMP AS updated_at`;
      return this.withDeptTs(toDepartment(rows[0]!), false);
    } catch (error) {
      if (isPgUnique(error)) throw conflict();
      throw error;
    }
  }

  async listDepartments(branchId?: number): Promise<DepartmentRecord[]> {
    const rows =
      branchId === undefined
        ? await this.prisma.db.$queryRaw<DepartmentRow[]>`
            SELECT
              ma_khoa_phong AS id,
              ten_khoa_phong AS name,
              mo_ta AS description,
              ma_chi_nhanh AS branch_id,
              CURRENT_TIMESTAMP AS created_at,
              CURRENT_TIMESTAMP AS updated_at
            FROM khoaphong
            ORDER BY ma_khoa_phong ASC`
        : await this.prisma.db.$queryRaw<DepartmentRow[]>`
            SELECT
              ma_khoa_phong AS id,
              ten_khoa_phong AS name,
              mo_ta AS description,
              ma_chi_nhanh AS branch_id,
              CURRENT_TIMESTAMP AS created_at,
              CURRENT_TIMESTAMP AS updated_at
            FROM khoaphong
            WHERE ma_chi_nhanh = ${BigInt(branchId)}
            ORDER BY ma_khoa_phong ASC`;
    return rows.map((row) => this.withDeptTs(toDepartment(row), false));
  }

  async getDepartment(id: number): Promise<DepartmentRecord | null> {
    const rows = await this.prisma.db.$queryRaw<DepartmentRow[]>`
      SELECT
        ma_khoa_phong AS id,
        ten_khoa_phong AS name,
        mo_ta AS description,
        ma_chi_nhanh AS branch_id,
        CURRENT_TIMESTAMP AS created_at,
        CURRENT_TIMESTAMP AS updated_at
      FROM khoaphong
      WHERE ma_khoa_phong = ${BigInt(id)}`;
    return rows[0] ? this.withDeptTs(toDepartment(rows[0]), false) : null;
  }

  async updateDepartment(
    id: number,
    changes: { name?: string; description?: string | null; branchId?: number },
  ): Promise<DepartmentRecord | null> {
    const current = await this.getDepartment(id);
    if (!current) return null;
    const nextName = changes.name !== undefined ? changes.name : current.name;
    const nextBranch = changes.branchId !== undefined ? changes.branchId : current.branch_id;
    const dup = await this.prisma.db.$queryRaw<{ ma_khoa_phong: bigint }[]>`
      SELECT ma_khoa_phong FROM khoaphong
      WHERE ma_chi_nhanh = ${BigInt(nextBranch)}
        AND lower(btrim(ten_khoa_phong)) = lower(btrim(${nextName}))
        AND ma_khoa_phong <> ${BigInt(id)}
      LIMIT 1`;
    if (dup.length > 0) throw conflict();
    const sets: Prisma.Sql[] = [];
    if (changes.name !== undefined) sets.push(Prisma.sql`ten_khoa_phong = ${changes.name}`);
    if (changes.description !== undefined) {
      sets.push(Prisma.sql`mo_ta = ${changes.description}`);
    }
    if (changes.branchId !== undefined) {
      sets.push(Prisma.sql`ma_chi_nhanh = ${BigInt(changes.branchId)}`);
    }
    if (sets.length === 0) return current;
    try {
      const rows = await this.prisma.db.$queryRaw<DepartmentRow[]>`
        UPDATE khoaphong
        SET ${Prisma.join(sets, ', ')}
        WHERE ma_khoa_phong = ${BigInt(id)}
        RETURNING
          ma_khoa_phong AS id,
          ten_khoa_phong AS name,
          mo_ta AS description,
          ma_chi_nhanh AS branch_id,
          CURRENT_TIMESTAMP AS created_at,
          CURRENT_TIMESTAMP AS updated_at`;
      return rows[0] ? this.withDeptTs(toDepartment(rows[0]), true) : null;
    } catch (error) {
      if (isPgUnique(error) || isForeignKeyViolation(error)) throw conflict();
      throw error;
    }
  }

  async deleteDepartment(id: number): Promise<boolean> {
    try {
      return await this.prisma.db.$transaction(async (tx) => {
        await tx.$executeRaw`
          UPDATE phongkham SET ma_khoa_phong = NULL WHERE ma_khoa_phong = ${BigInt(id)}`;
        await tx.$executeRaw`
          UPDATE nhanvien SET ma_khoa_phong = NULL WHERE ma_khoa_phong = ${BigInt(id)}`;
        const count = await tx.$executeRaw`
          DELETE FROM khoaphong WHERE ma_khoa_phong = ${BigInt(id)}`;
        return count > 0;
      });
    } catch (error) {
      if (isForeignKeyViolation(error)) throw conflict();
      throw error;
    }
  }

  // ---- Rooms (phongkham) ----

  async createRoom(input: {
    name: string;
    description: string | null;
    departmentId: number;
  }): Promise<RoomRecord> {
    const deptRows = await this.prisma.db.$queryRaw<{ ma_chi_nhanh: bigint }[]>`
      SELECT ma_chi_nhanh FROM khoaphong WHERE ma_khoa_phong = ${BigInt(input.departmentId)}`;
    const dept = deptRows[0];
    if (!dept) throw notFound();
    const normName = input.name.trim().toLowerCase();
    const sameDeptRooms = await this.prisma.db.$queryRaw<{ id: bigint; name: string }[]>`
      SELECT ma_phong_kham AS id, ten_phong_kham AS name
      FROM phongkham
      WHERE ma_khoa_phong = ${BigInt(input.departmentId)}`;
    for (const r of sameDeptRooms) {
      const displayName = this.roomNames.get(Number(r.id)) ?? r.name;
      if (displayName.trim().toLowerCase() === normName) throw conflict();
    }
    const insertWithDbName = async (dbName: string): Promise<RoomRow> => {
      const rows = await this.prisma.db.$queryRaw<RoomRow[]>`
        INSERT INTO phongkham (ten_phong_kham, ma_chi_nhanh, ma_khoa_phong)
        VALUES (${dbName}, ${dept.ma_chi_nhanh}, ${BigInt(input.departmentId)})
        RETURNING
          ma_phong_kham AS id,
          ten_phong_kham AS name,
          NULL::text AS description,
          ma_khoa_phong AS department_id,
          CURRENT_TIMESTAMP AS created_at,
          CURRENT_TIMESTAMP AS updated_at`;
      return rows[0]!;
    };
    let row: RoomRow;
    try {
      row = await insertWithDbName(input.name);
    } catch (error) {
      if (!isPgUnique(error)) throw error;
      const existingInBranch = await this.prisma.db.$queryRaw<
        { ma_khoa_phong: bigint | null }[]
      >`
        SELECT ma_khoa_phong FROM phongkham
        WHERE ma_chi_nhanh = ${dept.ma_chi_nhanh}
          AND lower(btrim(ten_phong_kham)) = lower(btrim(${input.name}))
        LIMIT 1`;
      if (
        existingInBranch[0] &&
        existingInBranch[0].ma_khoa_phong !== null &&
        Number(existingInBranch[0].ma_khoa_phong) === input.departmentId
      ) {
        throw conflict();
      }
      try {
        row = await insertWithDbName(`${input.name} [d${input.departmentId}]`);
      } catch (retryError) {
        if (isPgUnique(retryError)) throw conflict();
        throw retryError;
      }
    }
    const id = Number(row.id);
    this.roomDescriptions.set(id, input.description);
    this.roomNames.set(id, input.name);
    return this.withRoomMeta(toRoom(row), false);
  }

  async listRooms(departmentId?: number): Promise<RoomRecord[]> {
    const rows =
      departmentId === undefined
        ? await this.prisma.db.$queryRaw<RoomRow[]>`
            SELECT
              ma_phong_kham AS id,
              ten_phong_kham AS name,
              NULL::text AS description,
              ma_khoa_phong AS department_id,
              CURRENT_TIMESTAMP AS created_at,
              CURRENT_TIMESTAMP AS updated_at
            FROM phongkham
            ORDER BY ma_phong_kham ASC`
        : await this.prisma.db.$queryRaw<RoomRow[]>`
            SELECT
              ma_phong_kham AS id,
              ten_phong_kham AS name,
              NULL::text AS description,
              ma_khoa_phong AS department_id,
              CURRENT_TIMESTAMP AS created_at,
              CURRENT_TIMESTAMP AS updated_at
            FROM phongkham
            WHERE ma_khoa_phong = ${BigInt(departmentId)}
            ORDER BY ma_phong_kham ASC`;
    return rows.map((row) => this.withRoomMeta(toRoom(row), false));
  }

  async getRoom(id: number): Promise<RoomRecord | null> {
    const rows = await this.prisma.db.$queryRaw<RoomRow[]>`
      SELECT
        ma_phong_kham AS id,
        ten_phong_kham AS name,
        NULL::text AS description,
        ma_khoa_phong AS department_id,
        CURRENT_TIMESTAMP AS created_at,
        CURRENT_TIMESTAMP AS updated_at
      FROM phongkham
      WHERE ma_phong_kham = ${BigInt(id)}`;
    return rows[0] ? this.withRoomMeta(toRoom(rows[0]), false) : null;
  }

  async updateRoom(
    id: number,
    changes: { name?: string; description?: string | null; departmentId?: number },
  ): Promise<RoomRecord | null> {
    const current = await this.getRoom(id);
    if (!current) return null;
    const nextDeptId =
      changes.departmentId !== undefined ? changes.departmentId : current.department_id;
    const nextName = changes.name !== undefined ? changes.name : current.name;
    if (nextDeptId !== null) {
      const sameDeptRooms = await this.prisma.db.$queryRaw<{ id: bigint; name: string }[]>`
        SELECT ma_phong_kham AS id, ten_phong_kham AS name
        FROM phongkham
        WHERE ma_khoa_phong = ${BigInt(nextDeptId)}
          AND ma_phong_kham <> ${BigInt(id)}`;
      const normName = nextName.trim().toLowerCase();
      for (const r of sameDeptRooms) {
        const displayName = this.roomNames.get(Number(r.id)) ?? r.name;
        if (displayName.trim().toLowerCase() === normName) throw conflict();
      }
    }
    if (changes.description !== undefined) {
      this.roomDescriptions.set(id, changes.description);
    }
    const sets: Prisma.Sql[] = [];
    if (changes.name !== undefined) sets.push(Prisma.sql`ten_phong_kham = ${changes.name}`);
    if (changes.departmentId !== undefined) {
      const deptRows = await this.prisma.db.$queryRaw<{ ma_chi_nhanh: bigint }[]>`
        SELECT ma_chi_nhanh FROM khoaphong WHERE ma_khoa_phong = ${BigInt(changes.departmentId)}`;
      const dept = deptRows[0];
      if (!dept) throw notFound();
      sets.push(Prisma.sql`ma_khoa_phong = ${BigInt(changes.departmentId)}`);
      sets.push(Prisma.sql`ma_chi_nhanh = ${dept.ma_chi_nhanh}`);
    }
    if (sets.length === 0) {
      return this.withRoomMeta(current, changes.description !== undefined);
    }
    try {
      const rows = await this.prisma.db.$queryRaw<RoomRow[]>`
        UPDATE phongkham
        SET ${Prisma.join(sets, ', ')}
        WHERE ma_phong_kham = ${BigInt(id)}
        RETURNING
          ma_phong_kham AS id,
          ten_phong_kham AS name,
          NULL::text AS description,
          ma_khoa_phong AS department_id,
          CURRENT_TIMESTAMP AS created_at,
          CURRENT_TIMESTAMP AS updated_at`;
      if (!rows[0]) return null;
      if (changes.name !== undefined) this.roomNames.set(id, changes.name);
      return this.withRoomMeta(toRoom(rows[0]), true);
    } catch (error) {
      if (isPgUnique(error)) throw conflict();
      throw error;
    }
  }

  async deleteRoom(id: number): Promise<boolean> {
    try {
      return await this.prisma.db.$transaction(async (tx) => {
        await tx.$executeRaw`
          UPDATE nhanvien SET ma_phong_kham = NULL WHERE ma_phong_kham = ${BigInt(id)}`;
        const count = await tx.$executeRaw`
          DELETE FROM phongkham WHERE ma_phong_kham = ${BigInt(id)}`;
        return count > 0;
      });
    } catch (error) {
      if (isForeignKeyViolation(error)) throw conflict();
      throw error;
    }
  }

  // ---- Templates (maubieu / phanmau / cauhoi / luachon) ----

  async createTemplate(input: {
    codeTemplate: string;
    name: string;
    description: string | null;
    version: string;
    isActive: string;
  }): Promise<TemplateSummaryRecord> {
    const versionNum = Math.max(1, Number.parseInt(input.version, 10) || 1);
    try {
      return await this.prisma.db.$transaction(async (tx) => {
        await tx.$executeRaw`
          INSERT INTO danhmucloaimau (ma_loai_mau, ten_loai, mo_ta)
          VALUES ('MAU_KHAM', 'Mẫu bệnh án chuẩn', 'Mẫu phiếu khám')
          ON CONFLICT (ma_loai_mau) DO NOTHING`;

        const rows = await tx.$queryRaw<TemplateRow[]>`
          INSERT INTO maubieu (
            ma_code, phien_ban, loai_mau, ten_mau, mo_ta, trang_thai, pham_vi_chia_se
          )
          VALUES (
            ${input.codeTemplate},
            ${versionNum},
            'MAU_KHAM',
            ${input.name},
            ${input.description},
            'NHAP',
            NULL
          )
          RETURNING
            ma_mau,
            ma_code AS code_template,
            ten_mau AS name,
            mo_ta AS description,
            phien_ban,
            trang_thai,
            FALSE AS in_use,
            thoi_diem_tao AS created_at,
            thoi_diem_cap_nhat AS updated_at`;
        this.templateVersions.set(input.codeTemplate, input.version);
        this.templateActive.set(input.codeTemplate, input.isActive);
        return toTemplateSummary(rows[0]!, input.version, input.isActive);
      });
    } catch (error) {
      if (isPgUnique(error)) throw conflict();
      throw error;
    }
  }

  async listTemplates(
    skip: number,
    take: number,
  ): Promise<{ items: TemplateSummaryRecord[]; total: number }> {
    const [rows, counts] = await Promise.all([
      this.prisma.db.$queryRaw<TemplateRow[]>`
        SELECT * FROM (
          SELECT DISTINCT ON (m.ma_code)
            m.ma_mau,
            m.ma_code AS code_template,
            m.ten_mau AS name,
            m.mo_ta AS description,
            m.phien_ban,
            m.trang_thai,
            (
              m.trang_thai <> 'NHAP'
              OR EXISTS (SELECT 1 FROM phieutraloi p WHERE p.ma_mau = m.ma_mau)
            ) AS in_use,
            m.thoi_diem_tao AS created_at,
            m.thoi_diem_cap_nhat AS updated_at
          FROM maubieu m
          ORDER BY m.ma_code ASC, m.phien_ban DESC
        ) latest
        ORDER BY latest.code_template COLLATE "C" ASC
        LIMIT ${take} OFFSET ${skip}`,
      this.prisma.db.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(DISTINCT ma_code)::bigint AS count FROM maubieu`,
    ]);
    return {
      items: rows.map((r) =>
        toTemplateSummary(
          r,
          this.templateVersions.get(r.code_template),
          this.templateActive.get(r.code_template),
        ),
      ),
      total: Number(counts[0]?.count ?? 0),
    };
  }

  async getTemplate(code: string): Promise<TemplateDetailRecord | null> {
    const rows = await this.prisma.db.$queryRaw<TemplateRow[]>`
      SELECT
        m.ma_mau,
        m.ma_code AS code_template,
        m.ten_mau AS name,
        m.mo_ta AS description,
        m.phien_ban,
        m.trang_thai,
        (
          m.trang_thai <> 'NHAP'
          OR EXISTS (SELECT 1 FROM phieutraloi p WHERE p.ma_mau = m.ma_mau)
        ) AS in_use,
        m.thoi_diem_tao AS created_at,
        m.thoi_diem_cap_nhat AS updated_at
      FROM maubieu m
      WHERE m.ma_code = ${code}
      ORDER BY m.phien_ban DESC
      LIMIT 1`;
    const tpl = rows[0];
    if (!tpl) return null;

    const sectionRows = await this.prisma.db.$queryRaw<SectionRow[]>`
      SELECT
        s.ma_phan AS section_id,
        ${tpl.code_template}::text AS code_template,
        s.tieu_de AS title,
        s.thu_tu AS sort_order
      FROM phanmau s
      WHERE s.ma_mau = ${tpl.ma_mau}
      ORDER BY s.thu_tu ASC, s.ma_phan ASC`;
    if (sectionRows.length === 0) {
      return {
        ...toTemplateSummary(
          tpl,
          this.templateVersions.get(tpl.code_template),
          this.templateActive.get(tpl.code_template),
        ),
        sections: [],
      };
    }

    const questionRows = await this.prisma.db.$queryRaw<QuestionRow[]>`
      SELECT
        q.ma_cau_hoi,
        q.ma_code AS question_id,
        q.ma_phan AS section_id,
        q.noi_dung AS question_text,
        q.loai_cau_hoi,
        q.thu_tu AS sort_order,
        q.bat_buoc,
        q.dieu_kien_hien_thi,
        parent.ma_code AS parent_question_id
      FROM cauhoi q
      LEFT JOIN cauhoi parent ON parent.ma_cau_hoi = q.ma_cau_hoi_cha
      WHERE q.ma_mau = ${tpl.ma_mau}
      ORDER BY q.thu_tu ASC, q.ma_code COLLATE "C" ASC`;

    const questionIds = questionRows.map((q) => q.ma_cau_hoi);
    const optionRows =
      questionIds.length === 0
        ? []
        : await this.prisma.db.$queryRaw<OptionRow[]>`
            SELECT
              l.ma_lua_chon AS option_id,
              q.ma_code AS question_code,
              l.noi_dung AS option_text,
              l.ma_code AS option_value,
              l.thu_tu AS sort_order
            FROM luachon l
            JOIN cauhoi q ON q.ma_cau_hoi = l.ma_cau_hoi
            WHERE l.ma_cau_hoi = ANY(${questionIds}::bigint[])
            ORDER BY l.thu_tu ASC, l.ma_lua_chon ASC`;

    const optionsByQuestion = new Map<string, TemplateOptionRecord[]>();
    for (const opt of optionRows) {
      const list = optionsByQuestion.get(opt.question_code) ?? [];
      list.push(toOptionRecord(opt, this.optionValues.get(Number(opt.option_id))));
      optionsByQuestion.set(opt.question_code, list);
    }

    const questionsBySection = new Map<string, TemplateQuestionRecord[]>();
    for (const q of questionRows) {
      const sKey = String(q.section_id);
      const list = questionsBySection.get(sKey) ?? [];
      list.push(
        toQuestionRecord(
          q,
          optionsByQuestion.get(q.question_id) ?? [],
          this.questionMeta.get(q.question_id),
        ),
      );
      questionsBySection.set(sKey, list);
    }
    for (const list of questionsBySection.values()) {
      list.sort((a, b) => a.order - b.order || (a.question_id < b.question_id ? -1 : a.question_id > b.question_id ? 1 : 0));
    }

    const sections: TemplateSectionRecord[] = sectionRows
      .map((sec) => ({
        ...toSectionSummary(sec, this.sectionMeta.get(Number(sec.section_id))),
        questions: questionsBySection.get(String(sec.section_id)) ?? [],
      }))
      .sort((a, b) => a.order - b.order || a.section_id - b.section_id);

    return {
      ...toTemplateSummary(
        tpl,
        this.templateVersions.get(tpl.code_template),
        this.templateActive.get(tpl.code_template),
      ),
      sections,
    };
  }

  async updateTemplate(
    code: string,
    changes: {
      name?: string;
      description?: string | null;
      version?: string;
      isActive?: string;
    },
  ): Promise<TemplateSummaryRecord | null> {
    const existingRows = await this.prisma.db.$queryRaw<TemplateRow[]>`
      SELECT
        m.ma_mau,
        m.ma_code AS code_template,
        m.ten_mau AS name,
        m.mo_ta AS description,
        m.phien_ban,
        m.trang_thai,
        FALSE AS in_use,
        m.thoi_diem_tao AS created_at,
        m.thoi_diem_cap_nhat AS updated_at
      FROM maubieu m
      WHERE m.ma_code = ${code}
      ORDER BY m.phien_ban DESC
      LIMIT 1`;
    const current = existingRows[0];
    if (!current) return null;

    if (current.trang_thai !== 'NHAP') {
      const currentVersion = this.templateVersions.get(current.code_template) ?? `${current.phien_ban}.0`;
      const contentEdited =
        (changes.name !== undefined && changes.name !== current.name) ||
        (changes.description !== undefined && changes.description !== current.description) ||
        (changes.version !== undefined && changes.version !== currentVersion);
      if (contentEdited) {
        throw new AppException('4105');
      }
      if (changes.isActive === undefined) {
        return toTemplateSummary(
          current,
          this.templateVersions.get(current.code_template),
          this.templateActive.get(current.code_template),
        );
      }
      this.templateActive.set(current.code_template, changes.isActive);
      const nextStatus = changes.isActive === '0' ? 'NGUNG_DUNG' : 'DANG_DUNG';
      const rows = await this.prisma.db.$queryRaw<TemplateRow[]>`
        UPDATE maubieu
        SET trang_thai = ${nextStatus}
        WHERE ma_mau = ${current.ma_mau}
        RETURNING
          ma_mau,
          ma_code AS code_template,
          ten_mau AS name,
          mo_ta AS description,
          phien_ban,
          trang_thai,
          TRUE AS in_use,
          thoi_diem_tao AS created_at,
          thoi_diem_cap_nhat AS updated_at`;
      return rows[0]
        ? toTemplateSummary(
            rows[0],
            this.templateVersions.get(current.code_template),
            this.templateActive.get(current.code_template),
          )
        : null;
    }

    const sets: Prisma.Sql[] = [];
    if (changes.name !== undefined) sets.push(Prisma.sql`ten_mau = ${changes.name}`);
    if (changes.description !== undefined) sets.push(Prisma.sql`mo_ta = ${changes.description}`);
    if (changes.version !== undefined) {
      this.templateVersions.set(current.code_template, changes.version);
      sets.push(Prisma.sql`phien_ban = ${Math.max(1, Number.parseInt(changes.version, 10) || 1)}`);
    }
    if (changes.isActive !== undefined) {
      this.templateActive.set(current.code_template, changes.isActive);
    }
    if (changes.isActive === '1') {
      const qCount = await this.prisma.db.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(*)::bigint AS count FROM cauhoi WHERE ma_mau = ${current.ma_mau}`;
      if (Number(qCount[0]?.count ?? 0) > 0) {
        sets.push(Prisma.sql`trang_thai = 'DANG_DUNG'`);
      }
    }
    if (sets.length === 0) {
      return toTemplateSummary(
        current,
        this.templateVersions.get(current.code_template),
        this.templateActive.get(current.code_template),
      );
    }

    try {
      const rows = await this.prisma.db.$queryRaw<TemplateRow[]>`
        UPDATE maubieu
        SET ${Prisma.join(sets, ', ')}
        WHERE ma_mau = ${current.ma_mau}
        RETURNING
          ma_mau,
          ma_code AS code_template,
          ten_mau AS name,
          mo_ta AS description,
          phien_ban,
          trang_thai,
          FALSE AS in_use,
          thoi_diem_tao AS created_at,
          thoi_diem_cap_nhat AS updated_at`;
      return rows[0]
        ? toTemplateSummary(
            rows[0],
            this.templateVersions.get(current.code_template),
            this.templateActive.get(current.code_template),
          )
        : null;
    } catch (error) {
      if (isPgUnique(error)) throw conflict();
      throw error;
    }
  }

  async deleteTemplate(code: string): Promise<'deleted' | 'in_use' | 'not_found'> {
    const rows = await this.prisma.db.$queryRaw<{ ma_mau: bigint; trang_thai: string; used: boolean }[]>`
      SELECT
        m.ma_mau,
        m.trang_thai,
        EXISTS (SELECT 1 FROM phieutraloi p WHERE p.ma_mau = m.ma_mau) AS used
      FROM maubieu m
      WHERE m.ma_code = ${code}
      ORDER BY m.phien_ban DESC
      LIMIT 1`;
    const existing = rows[0];
    if (!existing) return 'not_found';
    if (existing.used || existing.trang_thai !== 'NHAP' || this.isTemplateLocked(code)) return 'in_use';
    const count = await this.prisma.db.$executeRaw`
      DELETE FROM maubieu WHERE ma_mau = ${existing.ma_mau}`;
    return count > 0 ? 'deleted' : 'not_found';
  }

  async getTemplateMeta(code: string): Promise<TemplateMetaRecord | null> {
    const rows = await this.prisma.db.$queryRaw<{ code_template: string; in_use: boolean }[]>`
      SELECT
        m.ma_code AS code_template,
        (
          m.trang_thai <> 'NHAP'
          OR EXISTS (SELECT 1 FROM phieutraloi p WHERE p.ma_mau = m.ma_mau)
        ) AS in_use
      FROM maubieu m
      WHERE m.ma_code = ${code}
      ORDER BY m.phien_ban DESC
      LIMIT 1`;
    if (!rows[0]) return null;
    return {
      code_template: rows[0].code_template,
      in_use: rows[0].in_use || this.isTemplateLocked(rows[0].code_template),
    };
  }

  // ---- Template Sections (phanmau) ----

  async createSection(input: {
    codeTemplate: string;
    title: string;
    order: number;
    isRequired: string;
    filledBy: string;
  }): Promise<SectionSummaryRecord> {
    const tplRows = await this.prisma.db.$queryRaw<{ ma_mau: bigint }[]>`
      SELECT ma_mau FROM maubieu WHERE ma_code = ${input.codeTemplate} ORDER BY phien_ban DESC LIMIT 1`;
    const tpl = tplRows[0];
    if (!tpl) throw notFound();
    const maxRows = await this.prisma.db.$queryRaw<{ next_order: number }[]>`
      SELECT (COALESCE(MAX(thu_tu), 0) + 1)::int AS next_order
      FROM phanmau
      WHERE ma_mau = ${tpl.ma_mau}`;
    const dbOrder = maxRows[0]?.next_order ?? 1;
    try {
      const rows = await this.prisma.db.$queryRaw<SectionRow[]>`
        INSERT INTO phanmau (ma_mau, tieu_de, thu_tu)
        VALUES (${tpl.ma_mau}, ${input.title}, ${dbOrder})
        RETURNING
          ma_phan AS section_id,
          ${input.codeTemplate}::text AS code_template,
          tieu_de AS title,
          thu_tu AS sort_order`;
      const secRow = rows[0]!;
      const meta: SectionMeta = {
        is_required: input.isRequired,
        filled_by: input.filledBy,
        order: input.order,
      };
      this.sectionMeta.set(Number(secRow.section_id), meta);
      return toSectionSummary(secRow, meta);
    } catch (error) {
      if (isPgUnique(error)) throw conflict();
      throw error;
    }
  }

  async getSectionWithTemplate(sectionId: number): Promise<SectionWithTemplateRecord | null> {
    const rows = await this.prisma.db.$queryRaw<
      { section_id: bigint; code_template: string; in_use: boolean }[]
    >`
      SELECT
        s.ma_phan AS section_id,
        m.ma_code AS code_template,
        (
          m.trang_thai <> 'NHAP'
          OR EXISTS (SELECT 1 FROM phieutraloi p WHERE p.ma_mau = m.ma_mau)
        ) AS in_use
      FROM phanmau s
      JOIN maubieu m ON m.ma_mau = s.ma_mau
      WHERE s.ma_phan = ${BigInt(sectionId)}`;
    const row = rows[0];
    if (!row) return null;
    return {
      section_id: Number(row.section_id),
      code_template: row.code_template,
      in_use: row.in_use || this.isTemplateLocked(row.code_template),
    };
  }

  async updateSection(
    sectionId: number,
    changes: { title?: string; order?: number; isRequired?: string; filledBy?: string },
  ): Promise<SectionSummaryRecord | null> {
    const prevMeta = this.sectionMeta.get(sectionId) ?? { is_required: '0', filled_by: 'patient' };
    const nextMeta: SectionMeta = {
      is_required: changes.isRequired !== undefined ? changes.isRequired : prevMeta.is_required,
      filled_by: changes.filledBy !== undefined ? changes.filledBy : prevMeta.filled_by,
      order: changes.order !== undefined ? changes.order : prevMeta.order,
    };
    const sets: Prisma.Sql[] = [];
    if (changes.title !== undefined) sets.push(Prisma.sql`tieu_de = ${changes.title}`);
    if (sets.length === 0) {
      const rows = await this.prisma.db.$queryRaw<SectionRow[]>`
        SELECT s.ma_phan AS section_id, m.ma_code AS code_template, s.tieu_de AS title, s.thu_tu AS sort_order
        FROM phanmau s
        JOIN maubieu m ON m.ma_mau = s.ma_mau
        WHERE s.ma_phan = ${BigInt(sectionId)}`;
      if (!rows[0]) return null;
      this.sectionMeta.set(sectionId, nextMeta);
      return toSectionSummary(rows[0], nextMeta);
    }
    try {
      const rows = await this.prisma.db.$queryRaw<SectionRow[]>`
        UPDATE phanmau s
        SET ${Prisma.join(sets, ', ')}
        FROM maubieu m
        WHERE s.ma_mau = m.ma_mau
          AND s.ma_phan = ${BigInt(sectionId)}
        RETURNING
          s.ma_phan AS section_id,
          m.ma_code AS code_template,
          s.tieu_de AS title,
          s.thu_tu AS sort_order`;
      if (!rows[0]) return null;
      this.sectionMeta.set(sectionId, nextMeta);
      return toSectionSummary(rows[0], nextMeta);
    } catch (error) {
      if (isPgUnique(error)) throw conflict();
      throw error;
    }
  }

  async deleteSection(sectionId: number): Promise<boolean> {
    const count = await this.prisma.db.$executeRaw`
      DELETE FROM phanmau WHERE ma_phan = ${BigInt(sectionId)}`;
    return count > 0;
  }

  // ---- Template Questions & Options (cauhoi / luachon) ----

  async getQuestionWithTemplate(questionId: string): Promise<QuestionWithTemplateRecord | null> {
    const rows = await this.prisma.db.$queryRaw<
      {
        question_id: string;
        section_id: bigint;
        code_template: string;
        loai_cau_hoi: string;
        in_use: boolean;
      }[]
    >`
      SELECT
        q.ma_code AS question_id,
        q.ma_phan AS section_id,
        m.ma_code AS code_template,
        q.loai_cau_hoi,
        (
          m.trang_thai <> 'NHAP'
          OR EXISTS (SELECT 1 FROM phieutraloi p WHERE p.ma_mau = m.ma_mau)
        ) AS in_use
      FROM cauhoi q
      JOIN phanmau s ON s.ma_phan = q.ma_phan
      JOIN maubieu m ON m.ma_mau = s.ma_mau
      WHERE q.ma_code = ${questionId}
      ORDER BY m.phien_ban DESC, q.ma_cau_hoi DESC
      LIMIT 1`;
    const row = rows[0];
    if (!row) return null;
    const qMeta = this.questionMeta.get(row.question_id);
    return {
      question_id: row.question_id,
      section_id: Number(row.section_id),
      code_template: row.code_template,
      type_question: qMeta?.type_question ?? DB_TO_API_QTYPE[row.loai_cau_hoi] ?? 'text',
      in_use: row.in_use || this.isTemplateLocked(row.code_template),
    };
  }

  async createQuestion(input: {
    questionId: string;
    sectionId: number;
    questionText: string;
    typeQuestion: string;
    order: number;
    placeholder: string | null;
    isRequired: string;
    helpText: string | null;
    allowImage: string;
    showIfAnswer: string | null;
    triggerImageUpload: string;
    parentQuestionId: string | null;
    options: CreateOptionInput[];
  }): Promise<TemplateQuestionRecord> {
    const dbQType = API_TO_DB_QTYPE[input.typeQuestion] ?? 'CHU';
    try {
      return await this.prisma.db.$transaction(async (tx) => {
        const secRows = await tx.$queryRaw<{ ma_mau: bigint }[]>`
          SELECT ma_mau FROM phanmau WHERE ma_phan = ${BigInt(input.sectionId)}`;
        const sec = secRows[0];
        if (!sec) throw notFound();

        const dupQ = await tx.$queryRaw<{ ma_cau_hoi: bigint }[]>`
          SELECT ma_cau_hoi FROM cauhoi WHERE ma_code = ${input.questionId} LIMIT 1`;
        if (dupQ.length > 0) throw conflict();

        let parentDbId: bigint | null = null;
        if (input.parentQuestionId !== null) {
          const pRows = await tx.$queryRaw<{ ma_cau_hoi: bigint }[]>`
            SELECT ma_cau_hoi FROM cauhoi
            WHERE ma_mau = ${sec.ma_mau} AND ma_code = ${input.parentQuestionId}
            LIMIT 1`;
          parentDbId = pRows[0]?.ma_cau_hoi ?? null;
        }
        const dieuKien =
          parentDbId !== null && input.showIfAnswer !== null
            ? JSON.stringify({ show_if_answer: input.showIfAnswer })
            : null;

        const maxQOrderRows = await tx.$queryRaw<{ next_order: number }[]>`
          SELECT (COALESCE(MAX(thu_tu), 0) + 1)::int AS next_order
          FROM cauhoi
          WHERE ma_phan = ${BigInt(input.sectionId)}`;
        const dbQOrder = maxQOrderRows[0]?.next_order ?? 1;

        const qRows = await tx.$queryRaw<QuestionRow[]>`
          INSERT INTO cauhoi (
            ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu,
            ma_cau_hoi_cha, dieu_kien_hien_thi
          )
          VALUES (
            ${sec.ma_mau},
            ${BigInt(input.sectionId)},
            ${input.questionId},
            ${input.questionText},
            ${dbQType},
            ${input.isRequired === '1'},
            ${dbQOrder},
            ${parentDbId},
            ${dieuKien}::jsonb
          )
          RETURNING
            ma_cau_hoi,
            ma_code AS question_id,
            ma_phan AS section_id,
            noi_dung AS question_text,
            loai_cau_hoi,
            thu_tu AS sort_order,
            bat_buoc,
            dieu_kien_hien_thi,
            ${input.parentQuestionId}::text AS parent_question_id`;
        const insertedQ = qRows[0]!;

        const options: TemplateOptionRecord[] = [];
        const usedCodes = new Set<string>();
        const usedOrders = new Set<number>();
        for (let idx = 0; idx < input.options.length; idx += 1) {
          const opt = input.options[idx]!;
          const optCode = toOptionCode(opt.optionValue, idx, usedCodes);
          let sortOrder = Math.max(1, opt.order);
          while (usedOrders.has(sortOrder)) sortOrder += 1;
          usedOrders.add(sortOrder);

          const optRows = await tx.$queryRaw<OptionRow[]>`
            INSERT INTO luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu)
            VALUES (${insertedQ.ma_cau_hoi}, ${dbQType}, ${optCode}, ${opt.optionText}, ${sortOrder})
            RETURNING
              ma_lua_chon AS option_id,
              ${input.questionId}::text AS question_code,
              noi_dung AS option_text,
              ma_code AS option_value,
              thu_tu AS sort_order`;
          const optRow = optRows[0]!;
          this.optionValues.set(Number(optRow.option_id), opt.optionValue);
          options.push(toOptionRecord(optRow, opt.optionValue));
        }

        const meta: QuestionMeta = {
          placeholder: input.placeholder,
          help_text: input.helpText,
          allow_image: input.allowImage,
          trigger_image_upload: input.triggerImageUpload,
          show_if_answer: input.showIfAnswer,
          order: input.order,
          type_question: input.typeQuestion,
        };
        this.questionMeta.set(insertedQ.question_id, meta);
        return toQuestionRecord(insertedQ, options, meta);
      });
    } catch (error) {
      if (isPgUnique(error)) throw conflict();
      throw error;
    }
  }

  async updateQuestion(
    questionId: string,
    changes: {
      questionText?: string;
      order?: number;
      placeholder?: string | null;
      isRequired?: string;
      helpText?: string | null;
      allowImage?: string;
      showIfAnswer?: string | null;
      triggerImageUpload?: string;
      parentQuestionId?: string | null;
      options?: UpdateOptionInput[];
    },
  ): Promise<TemplateQuestionRecord | null> {
    try {
      return await this.prisma.db.$transaction(async (tx) => {
        const currentRows = await tx.$queryRaw<
          (QuestionRow & { ma_mau: bigint })[]
        >`
          SELECT
            q.ma_cau_hoi,
            q.ma_mau,
            q.ma_code AS question_id,
            q.ma_phan AS section_id,
            q.noi_dung AS question_text,
            q.loai_cau_hoi,
            q.thu_tu AS sort_order,
            q.bat_buoc,
            q.dieu_kien_hien_thi,
            parent.ma_code AS parent_question_id
          FROM cauhoi q
          JOIN maubieu m ON m.ma_mau = q.ma_mau
          LEFT JOIN cauhoi parent ON parent.ma_cau_hoi = q.ma_cau_hoi_cha
          WHERE q.ma_code = ${questionId}
          ORDER BY m.phien_ban DESC, q.ma_cau_hoi DESC
          LIMIT 1
          FOR UPDATE OF q`;
        let questionRow = currentRows[0];
        if (!questionRow) return null;

        if (changes.options !== undefined) {
          const existingOptRows = await tx.$queryRaw<{ option_id: bigint }[]>`
            SELECT ma_lua_chon AS option_id
            FROM luachon
            WHERE ma_cau_hoi = ${questionRow.ma_cau_hoi}`;
          const existingIds = new Set(existingOptRows.map((row) => Number(row.option_id)));
          for (const opt of changes.options) {
            if (opt.id !== undefined && !existingIds.has(opt.id)) {
              throw notFound();
            }
          }

          const keptIds = changes.options
            .filter((opt): opt is UpdateOptionInput & { id: number } => opt.id !== undefined)
            .map((opt) => BigInt(opt.id));
          if (keptIds.length === 0) {
            await tx.$executeRaw`
              DELETE FROM luachon WHERE ma_cau_hoi = ${questionRow.ma_cau_hoi}`;
          } else {
            await tx.$executeRaw`
              DELETE FROM luachon
              WHERE ma_cau_hoi = ${questionRow.ma_cau_hoi}
                AND NOT (ma_lua_chon = ANY(${keptIds}::bigint[]))`;
          }

          const usedCodes = new Set<string>();
          const usedOrders = new Set<number>();
          for (let idx = 0; idx < changes.options.length; idx += 1) {
            const opt = changes.options[idx]!;
            const optCode = toOptionCode(opt.optionValue, idx, usedCodes);
            let sortOrder = Math.max(1, opt.order);
            while (usedOrders.has(sortOrder)) sortOrder += 1;
            usedOrders.add(sortOrder);

            if (opt.id !== undefined) {
              await tx.$executeRaw`
                UPDATE luachon
                SET noi_dung = ${opt.optionText},
                    ma_code = ${optCode},
                    thu_tu = ${sortOrder}
                WHERE ma_lua_chon = ${BigInt(opt.id)} AND ma_cau_hoi = ${questionRow.ma_cau_hoi}`;
              this.optionValues.set(opt.id, opt.optionValue);
            } else {
              const insertedOpt = await tx.$queryRaw<{ ma_lua_chon: bigint }[]>`
                INSERT INTO luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu)
                VALUES (
                  ${questionRow.ma_cau_hoi},
                  ${questionRow.loai_cau_hoi},
                  ${optCode},
                  ${opt.optionText},
                  ${sortOrder}
                )
                RETURNING ma_lua_chon`;
              if (insertedOpt[0]) {
                this.optionValues.set(Number(insertedOpt[0].ma_lua_chon), opt.optionValue);
              }
            }
          }
        }

        const sets: Prisma.Sql[] = [];
        if (changes.questionText !== undefined) {
          sets.push(Prisma.sql`noi_dung = ${changes.questionText}`);
        }
        if (changes.isRequired !== undefined) {
          sets.push(Prisma.sql`bat_buoc = ${changes.isRequired === '1'}`);
        }
        let nextParentCode = questionRow.parent_question_id;
        let nextParentDbId: bigint | null | undefined;
        if (changes.parentQuestionId !== undefined) {
          nextParentCode = changes.parentQuestionId;
          if (changes.parentQuestionId === null) {
            nextParentDbId = null;
          } else {
            const pRows = await tx.$queryRaw<{ ma_cau_hoi: bigint }[]>`
              SELECT ma_cau_hoi FROM cauhoi
              WHERE ma_mau = ${questionRow.ma_mau} AND ma_code = ${changes.parentQuestionId}
              LIMIT 1`;
            nextParentDbId = pRows[0]?.ma_cau_hoi ?? null;
          }
          sets.push(Prisma.sql`ma_cau_hoi_cha = ${nextParentDbId}`);
        }
        if (changes.showIfAnswer !== undefined || changes.parentQuestionId !== undefined) {
          const effectiveParent =
            nextParentDbId !== undefined ? nextParentDbId !== null : nextParentCode !== null;
          const showIf =
            changes.showIfAnswer !== undefined
              ? changes.showIfAnswer
              : extractShowIfAnswer(questionRow.dieu_kien_hien_thi);
          const dieuKien =
            effectiveParent && showIf !== null
              ? JSON.stringify({ show_if_answer: showIf })
              : null;
          sets.push(Prisma.sql`dieu_kien_hien_thi = ${dieuKien}::jsonb`);
        }

        if (sets.length > 0) {
          const updatedRows = await tx.$queryRaw<(QuestionRow & { ma_mau: bigint })[]>`
            UPDATE cauhoi
            SET ${Prisma.join(sets, ', ')}
            WHERE ma_cau_hoi = ${questionRow.ma_cau_hoi}
            RETURNING
              ma_cau_hoi,
              ma_mau,
              ma_code AS question_id,
              ma_phan AS section_id,
              noi_dung AS question_text,
              loai_cau_hoi,
              thu_tu AS sort_order,
              bat_buoc,
              dieu_kien_hien_thi,
              ${nextParentCode}::text AS parent_question_id`;
          questionRow = updatedRows[0]!;
        }

        const finalOptions = await tx.$queryRaw<OptionRow[]>`
          SELECT
            ma_lua_chon AS option_id,
            ${questionRow.question_id}::text AS question_code,
            noi_dung AS option_text,
            ma_code AS option_value,
            thu_tu AS sort_order
          FROM luachon
          WHERE ma_cau_hoi = ${questionRow.ma_cau_hoi}
          ORDER BY thu_tu ASC, ma_lua_chon ASC`;
        const prevQMeta = this.questionMeta.get(questionRow.question_id) ?? {};
        const nextQMeta: QuestionMeta = {
          placeholder:
            changes.placeholder !== undefined ? changes.placeholder : prevQMeta.placeholder,
          help_text: changes.helpText !== undefined ? changes.helpText : prevQMeta.help_text,
          allow_image:
            changes.allowImage !== undefined ? changes.allowImage : prevQMeta.allow_image,
          trigger_image_upload:
            changes.triggerImageUpload !== undefined
              ? changes.triggerImageUpload
              : prevQMeta.trigger_image_upload,
          show_if_answer:
            changes.showIfAnswer !== undefined ? changes.showIfAnswer : prevQMeta.show_if_answer,
          order: changes.order !== undefined ? changes.order : prevQMeta.order,
          type_question: prevQMeta.type_question,
        };
        this.questionMeta.set(questionRow.question_id, nextQMeta);
        return toQuestionRecord(
          questionRow,
          finalOptions.map((o) => toOptionRecord(o, this.optionValues.get(Number(o.option_id)))),
          nextQMeta,
        );
      });
    } catch (error) {
      if (isPgUnique(error)) throw conflict();
      throw error;
    }
  }

  async deleteQuestion(questionId: string): Promise<boolean> {
    const rows = await this.prisma.db.$queryRaw<{ ma_cau_hoi: bigint }[]>`
      SELECT q.ma_cau_hoi
      FROM cauhoi q
      JOIN maubieu m ON m.ma_mau = q.ma_mau
      WHERE q.ma_code = ${questionId}
      ORDER BY m.phien_ban DESC, q.ma_cau_hoi DESC
      LIMIT 1`;
    const target = rows[0];
    if (!target) return false;
    await this.prisma.db.$executeRaw`
      UPDATE cauhoi
      SET ma_cau_hoi_cha = NULL, dieu_kien_hien_thi = NULL
      WHERE ma_cau_hoi_cha = ${target.ma_cau_hoi}`;
    const count = await this.prisma.db.$executeRaw`
      DELETE FROM cauhoi WHERE ma_cau_hoi = ${target.ma_cau_hoi}`;
    this.questionMeta.delete(questionId);
    return count > 0;
  }
}
