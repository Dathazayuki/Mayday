import { Injectable } from '@nestjs/common';
import type { LabRequestData, LabRequestStatus, LabResultRequestData } from '@drmayday/shared';
import { AppException } from '../common/app.exception.js';
import { findOrderRecord, type RecordAccessInfo } from '../common/clinical-order.repository.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

interface LabRequestRow {
  id: bigint;
  medical_record_id: bigint;
  requested_by: bigint;
  status: string;
  note: string | null;
  created_at: Date;
}

interface LabItemRow {
  id: bigint;
  lab_request_id: bigint;
  test_name: string;
  description: string | null;
}

interface LabItemWithResultRow {
  item_id: bigint;
  lab_request_id: bigint;
  test_name: string;
  result_id: bigint | null;
  result_value: string | null;
  concluded_by: bigint | null;
  result_note: string | null;
}

@Injectable()
export class LabsRepository {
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
      CREATE TABLE IF NOT EXISTS lab_requests (
        id BIGSERIAL PRIMARY KEY,
        medical_record_id BIGINT NOT NULL,
        requested_by BIGINT NOT NULL,
        status VARCHAR(30) NOT NULL DEFAULT 'pending',
        note TEXT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await db.$executeRaw`
      CREATE TABLE IF NOT EXISTS lab_request_items (
        id BIGSERIAL PRIMARY KEY,
        lab_request_id BIGINT NOT NULL REFERENCES lab_requests(id) ON DELETE CASCADE,
        test_name VARCHAR(255) NOT NULL,
        description TEXT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await db.$executeRaw`
      CREATE TABLE IF NOT EXISTS lab_results (
        id BIGSERIAL PRIMARY KEY,
        lab_request_item_id BIGINT NOT NULL UNIQUE REFERENCES lab_request_items(id) ON DELETE CASCADE,
        result_value TEXT NULL,
        concluded_by BIGINT NULL,
        result_note TEXT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
  }

  findMedicalRecord(recordId: number): Promise<RecordAccessInfo | null> {
    return findOrderRecord(this.prisma.db, recordId);
  }

  async createRequest(
    input: {
      medicalRecordId: number;
      requestedBy: number;
      note: string | null;
      items: { test_name: string; description?: string }[];
    },
    authorize: (record: RecordAccessInfo) => void,
  ): Promise<{ request: LabRequestData; patientId: number }> {
    await this.ensureTables();
    return this.prisma.db.$transaction(async (tx) => {
      const record = await findOrderRecord(tx, input.medicalRecordId, true);
      if (!record) throw new AppException('4001');
      authorize(record);
      const headers = await tx.$queryRaw<LabRequestRow[]>`
        INSERT INTO lab_requests (medical_record_id, requested_by, status, note)
        VALUES (${BigInt(input.medicalRecordId)}, ${BigInt(input.requestedBy)}, 'pending', ${input.note})
        RETURNING id, medical_record_id, requested_by, status, note, created_at
      `;
      const header = headers[0]!;
      const values = input.items.map(
        (item) => Prisma.sql`(${header.id}, ${item.test_name}, ${item.description ?? null})`,
      );
      const savedItems = await tx.$queryRaw<LabItemRow[]>`
        INSERT INTO lab_request_items (lab_request_id, test_name, description)
        VALUES ${Prisma.join(values)}
        RETURNING id, lab_request_id, test_name, description
      `;
      const request: LabRequestData = {
        id: String(header.id),
        medical_record_id: String(header.medical_record_id),
        requested_by: String(header.requested_by),
        status: header.status as LabRequestStatus,
        note: header.note,
        items: savedItems.map((it) => ({
          id: String(it.id),
          test_name: it.test_name,
          description: it.description,
        })),
        created_at: header.created_at.toISOString(),
      };
      return { request, patientId: record.patientId };
    });
  }

  async listResultsByRecord(recordId: number): Promise<LabResultRequestData[]> {
    await this.ensureTables();
    const requests = await this.prisma.db.$queryRaw<LabRequestRow[]>`
      SELECT id, medical_record_id, requested_by, status, note, created_at
      FROM lab_requests
      WHERE medical_record_id = ${BigInt(recordId)}
      ORDER BY created_at DESC, id DESC
    `;
    if (requests.length === 0) return [];

    const requestIds = requests.map((r) => r.id);
    const items = await this.prisma.db.$queryRaw<LabItemWithResultRow[]>`
      SELECT
        i.id AS item_id,
        i.lab_request_id,
        i.test_name,
        res.id AS result_id,
        res.result_value,
        res.concluded_by,
        res.result_note
      FROM lab_request_items i
      LEFT JOIN lab_results res ON res.lab_request_item_id = i.id
      WHERE i.lab_request_id = ANY(${requestIds}::bigint[])
      ORDER BY i.id ASC
    `;

    const byReq = new Map<string, LabResultRequestData['items']>();
    for (const row of items) {
      const key = String(row.lab_request_id);
      const list = byReq.get(key) ?? [];
      list.push({
        id: String(row.item_id),
        test_name: row.test_name,
        result_id: row.result_id === null ? null : String(row.result_id),
        result_value: row.result_value,
        concluded_by: row.concluded_by === null ? null : String(row.concluded_by),
        result_note: row.result_note,
      });
      byReq.set(key, list);
    }

    return requests.map((req) => ({
      id: String(req.id),
      requested_by: String(req.requested_by),
      status: req.status as LabRequestStatus,
      note: req.note,
      items: byReq.get(String(req.id)) ?? [],
      created_at: req.created_at.toISOString(),
    }));
  }

  async upsertItemResult(input: {
    itemId: number;
    concludedBy: number;
    resultValue: string;
    resultNote: string | null;
  }): Promise<{ recordId: number; requestId: number } | null> {
    await this.ensureTables();
    // Serialize result entries for one request so two simultaneous results cannot
    // leave its aggregate status at in_progress after the last item was saved.
    return this.prisma.db.$transaction(async (tx) => {
      const found = await tx.$queryRaw<
        { item_id: bigint; lab_request_id: bigint; medical_record_id: bigint }[]
      >`
      SELECT i.id AS item_id, i.lab_request_id, r.medical_record_id
      FROM lab_request_items i
      JOIN lab_requests r ON r.id = i.lab_request_id
      WHERE i.id = ${BigInt(input.itemId)}
      FOR UPDATE OF r
    `;
      const row = found[0];
      if (!row) return null;

      await tx.$executeRaw`
      INSERT INTO lab_results (lab_request_item_id, result_value, concluded_by, result_note, updated_at)
      VALUES (
        ${row.item_id},
        ${input.resultValue},
        ${BigInt(input.concludedBy)},
        ${input.resultNote},
        NOW()
      )
      ON CONFLICT (lab_request_item_id) DO UPDATE
        SET result_value = EXCLUDED.result_value,
            concluded_by = EXCLUDED.concluded_by,
            result_note = EXCLUDED.result_note,
            updated_at = NOW()
    `;

      const counts = await tx.$queryRaw<{ total: bigint; done: bigint }[]>`
      SELECT
        COUNT(i.id)::bigint AS total,
        COUNT(res.id)::bigint AS done
      FROM lab_request_items i
      LEFT JOIN lab_results res ON res.lab_request_item_id = i.id
      WHERE i.lab_request_id = ${row.lab_request_id}
    `;
      const total = Number(counts[0]?.total ?? 0);
      const done = Number(counts[0]?.done ?? 0);
      const nextStatus =
        done >= total && total > 0 ? 'completed' : done > 0 ? 'in_progress' : 'pending';
      await tx.$executeRaw`
      UPDATE lab_requests SET status = ${nextStatus}, updated_at = NOW()
      WHERE id = ${row.lab_request_id}
    `;
      return { recordId: Number(row.medical_record_id), requestId: Number(row.lab_request_id) };
    });
  }
}
