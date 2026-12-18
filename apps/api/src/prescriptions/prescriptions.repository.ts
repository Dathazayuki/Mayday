import { Injectable } from '@nestjs/common';
import type {
  PrescriptionData,
  PrescriptionItemData,
  PrescriptionItemInput,
} from '@drmayday/shared';
import { AppException } from '../common/app.exception.js';
import { findOrderRecord, type RecordAccessInfo } from '../common/clinical-order.repository.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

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

  findMedicalRecord(recordId: number): Promise<RecordAccessInfo | null> {
    return findOrderRecord(this.prisma.db, recordId);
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

  async create(
    input: {
      medicalRecordId: number;
      createdBy: number;
      note: string | null;
      items: PrescriptionItemInput[];
    },
    authorize: (record: RecordAccessInfo) => void,
  ): Promise<{ patientId: number; prescription: PrescriptionData } | null> {
    await this.ensureTables();
    return this.prisma.db.$transaction(async (tx) => {
      const record = await findOrderRecord(tx, input.medicalRecordId, true);
      if (!record) throw new AppException('4001');
      authorize(record);
      const [header] = await tx.$queryRaw<PrescriptionRow[]>`
        INSERT INTO prescriptions (medical_record_id, created_by, note)
        VALUES (${BigInt(input.medicalRecordId)}, ${BigInt(input.createdBy)}, ${input.note})
        ON CONFLICT (medical_record_id) DO NOTHING
        RETURNING prescription_id, medical_record_id, created_by, note, created_at
      `;
      if (!header) return null;
      const values = input.items.map(
        (item) => Prisma.sql`(${header.prescription_id}, ${item.medicine_name},
          ${item.dosage ?? null}, ${item.frequency ?? null}, ${item.duration ?? null},
          ${item.instruction ?? null})`,
      );
      const savedItems = await tx.$queryRaw<PrescriptionItemRow[]>`
        INSERT INTO prescription_items (
          prescription_id, medicine_name, dosage, frequency, duration, instruction
        ) VALUES ${Prisma.join(values)}
        RETURNING prescription_item_id, prescription_id, medicine_name, dosage, frequency, duration, instruction
      `;
      return { patientId: record.patientId, prescription: toPrescription(header, savedItems) };
    });
  }
}
