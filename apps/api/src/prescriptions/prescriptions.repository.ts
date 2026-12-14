import { Injectable } from '@nestjs/common';
import type { PrescriptionData, PrescriptionItemData, PrescriptionItemInput } from '@drmayday/shared';
import { PrismaService } from '../prisma/prisma.service.js';

export interface RecordAccessInfo {
  recordId: number;
  patientId: number;
  assignedDoctorId: number | null;
  status: string;
}

interface PrescriptionRow {
  prescription_id: bigint;
  medical_record_id: bigint;
  created_by: bigint;
  note: string | null;
  created_at: Date;
}

interface PrescriptionItemRow {
  prescription_item_id: bigint;
  prescription_id: bigint;
  medicine_name: string;
  dosage: string | null;
  frequency: string | null;
  duration: string | null;
  instruction: string | null;
}

function toItem(row: PrescriptionItemRow): PrescriptionItemData {
  return {
    prescription_item_id: String(row.prescription_item_id),
    medicine_name: row.medicine_name,
    dosage: row.dosage,
    frequency: row.frequency,
    duration: row.duration,
    instruction: row.instruction,
  };
}

function toPrescription(row: PrescriptionRow, items: PrescriptionItemRow[]): PrescriptionData {
  return {
    prescription_id: String(row.prescription_id),
    medical_record_id: String(row.medical_record_id),
    created_by: String(row.created_by),
    note: row.note,
    items: items.map(toItem),
    created_at: row.created_at.toISOString(),
  };
}

@Injectable()
export class PrescriptionsRepository {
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
      CREATE TABLE IF NOT EXISTS prescriptions (
        prescription_id BIGSERIAL PRIMARY KEY,
        medical_record_id BIGINT NOT NULL UNIQUE,
        created_by BIGINT NOT NULL,
        note TEXT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await db.$executeRaw`
      CREATE TABLE IF NOT EXISTS prescription_items (
        prescription_item_id BIGSERIAL PRIMARY KEY,
        prescription_id BIGINT NOT NULL REFERENCES prescriptions(prescription_id) ON DELETE CASCADE,
        medicine_name VARCHAR(255) NOT NULL,
        dosage VARCHAR(255) NULL,
        frequency VARCHAR(255) NULL,
        duration VARCHAR(255) NULL,
        instruction TEXT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
  }

  /** Tìm bệnh án từ CSDL thật (hosobenhan + phienkham) hoặc bảng tương thích w6_medical_records. */
  async findMedicalRecord(recordId: number): Promise<RecordAccessInfo | null> {
    const realRows = await this.prisma.db.$queryRaw<
      {
        ma_ho_so: bigint;
        ma_benh_nhan: bigint;
        trang_thai: string;
        ma_bac_si: bigint | null;
      }[]
    >`
      SELECT h.ma_ho_so, h.ma_benh_nhan, h.trang_thai,
        (
          SELECT p.ma_bac_si
          FROM phienkham p
          WHERE p.ma_ho_so = h.ma_ho_so AND p.ma_bac_si IS NOT NULL
          ORDER BY p.lan_kham_thu DESC, p.ma_phien_kham DESC
          LIMIT 1
        ) AS ma_bac_si
      FROM hosobenhan h
      WHERE h.ma_ho_so = ${BigInt(recordId)}
      LIMIT 1
    `;
    const real = realRows[0];
    if (real) {
      return {
        recordId: Number(real.ma_ho_so),
        patientId: Number(real.ma_benh_nhan),
        assignedDoctorId: real.ma_bac_si === null ? null : Number(real.ma_bac_si),
        status: real.trang_thai,
      };
    }

    const legacyExists = await this.prisma.db.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'w6_medical_records'
      ) AS exists
    `;
    if (!legacyExists[0]?.exists) return null;

    const legacyRows = await this.prisma.db.$queryRaw<
      {
        medical_record_id: bigint;
        patient_id: bigint;
        assigned_doctor_id: bigint | null;
        status: string;
      }[]
    >`
      SELECT medical_record_id, patient_id, assigned_doctor_id, status
      FROM w6_medical_records
      WHERE medical_record_id = ${BigInt(recordId)}
      LIMIT 1
    `;
    const legacy = legacyRows[0];
    if (!legacy) return null;
    return {
      recordId: Number(legacy.medical_record_id),
      patientId: Number(legacy.patient_id),
      assignedDoctorId: legacy.assigned_doctor_id === null ? null : Number(legacy.assigned_doctor_id),
      status: legacy.status,
    };
  }

  async findByRecordId(recordId: number): Promise<PrescriptionData | null> {
    await this.ensureTables();
    const headers = await this.prisma.db.$queryRaw<PrescriptionRow[]>`
      SELECT prescription_id, medical_record_id, created_by, note, created_at
      FROM prescriptions
      WHERE medical_record_id = ${BigInt(recordId)}
      LIMIT 1
    `;
    const header = headers[0];
    if (!header) return null;
    const items = await this.prisma.db.$queryRaw<PrescriptionItemRow[]>`
      SELECT prescription_item_id, prescription_id, medicine_name, dosage, frequency, duration, instruction
      FROM prescription_items
      WHERE prescription_id = ${header.prescription_id}
      ORDER BY prescription_item_id ASC
    `;
    return toPrescription(header, items);
  }

  async create(input: {
    medicalRecordId: number;
    createdBy: number;
    note: string | null;
    items: PrescriptionItemInput[];
  }): Promise<PrescriptionData> {
    await this.ensureTables();
    const headers = await this.prisma.db.$queryRaw<PrescriptionRow[]>`
      INSERT INTO prescriptions (medical_record_id, created_by, note)
      VALUES (${BigInt(input.medicalRecordId)}, ${BigInt(input.createdBy)}, ${input.note})
      RETURNING prescription_id, medical_record_id, created_by, note, created_at
    `;
    const header = headers[0]!;
    const savedItems: PrescriptionItemRow[] = [];
    for (const item of input.items) {
      const rows = await this.prisma.db.$queryRaw<PrescriptionItemRow[]>`
        INSERT INTO prescription_items (
          prescription_id, medicine_name, dosage, frequency, duration, instruction
        )
        VALUES (
          ${header.prescription_id},
          ${item.medicine_name.trim()},
          ${item.dosage?.trim() || null},
          ${item.frequency?.trim() || null},
          ${item.duration?.trim() || null},
          ${item.instruction?.trim() || null}
        )
        RETURNING prescription_item_id, prescription_id, medicine_name, dosage, frequency, duration, instruction
      `;
      savedItems.push(rows[0]!);
    }
    return toPrescription(header, savedItems);
  }
}
