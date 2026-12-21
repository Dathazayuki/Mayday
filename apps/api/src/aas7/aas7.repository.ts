import type { Aas7ScoreData } from '@drmayday/shared';
import { Injectable } from '@nestjs/common';
import { toDbId } from '../prisma/db-id.js';
import { PrismaService } from '../prisma/prisma.service.js';

interface Aas7Row {
  id: bigint;
  patient_id: bigint;
  medical_record_id: bigint | null;
  score_date: string;
  has_swelling: boolean;
  onset_time: string | null;
  discomfort_score: number | null;
  activity_impact_score: number | null;
  appearance_impact_score: number | null;
  overall_severity_score: number | null;
  daily_score: number | null;
  updated_at: Date;
}

export interface Aas7RecordLookup {
  medical_record_id: number;
  patient_id: number;
  status: string;
  loai_benh_an: string;
}

export interface CreateAas7Input {
  patientId: number;
  medicalRecordId: number;
  loaiBenhAn: string;
  scoreDate: string;
  hasSwelling: boolean;
  onsetTime: string | null;
  discomfortScore: number | null;
  activityImpactScore: number | null;
  appearanceImpactScore: number | null;
  overallSeverityScore: number | null;
}

function toAas7(row: Aas7Row): Aas7ScoreData {
  const id = String(row.id);
  const ts = row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at);
  return {
    id,
    aas7_id: id,
    patient_id: String(row.patient_id),
    medical_record_id: row.medical_record_id === null ? null : String(row.medical_record_id),
    score_date: row.score_date,
    has_swelling: Boolean(row.has_swelling),
    onset_time: row.onset_time,
    discomfort_score: row.discomfort_score === null ? null : Number(row.discomfort_score),
    activity_impact_score:
      row.activity_impact_score === null ? null : Number(row.activity_impact_score),
    appearance_impact_score:
      row.appearance_impact_score === null ? null : Number(row.appearance_impact_score),
    overall_severity_score:
      row.overall_severity_score === null ? null : Number(row.overall_severity_score),
    daily_score: Number(row.daily_score ?? 0),
    created_at: ts,
    updated_at: ts,
  };
}

@Injectable()
export class Aas7Repository {
  constructor(private readonly prisma: PrismaService) {}

  async findActiveRecordForPatient(
    patientId: number,
  ): Promise<{ medical_record_id: number; status: string } | null> {
    const rows = await this.prisma.db.$queryRaw<{ medical_record_id: bigint; status: string }[]>`
      SELECT ma_ho_so AS medical_record_id, trang_thai AS status
      FROM hosobenhan
      WHERE ma_benh_nhan = ${toDbId(patientId)}
        AND trang_thai = 'in_progress'
        AND loai_benh_an IN ('CAP', 'MAN')
        AND COALESCE(ly_do_huy, '') <> 'DELETED'
      ORDER BY ma_ho_so DESC
      LIMIT 1`;
    return rows[0]
      ? { medical_record_id: Number(rows[0].medical_record_id), status: rows[0].status }
      : null;
  }

  async findRecord(recordId: number): Promise<Aas7RecordLookup | null> {
    const rows = await this.prisma.db.$queryRaw<
      { medical_record_id: bigint; patient_id: bigint; status: string; loai_benh_an: string }[]
    >`
      SELECT
        ma_ho_so AS medical_record_id,
        ma_benh_nhan AS patient_id,
        trang_thai AS status,
        loai_benh_an
      FROM hosobenhan
      WHERE ma_ho_so = ${toDbId(recordId)}
        AND COALESCE(ly_do_huy, '') <> 'DELETED'
      LIMIT 1`;
    if (!rows[0]) return null;
    return {
      medical_record_id: Number(rows[0].medical_record_id),
      patient_id: Number(rows[0].patient_id),
      status: rows[0].status,
      loai_benh_an: rows[0].loai_benh_an,
    };
  }

  async findUser(userId: number): Promise<{ user_id: number; role_name: string } | null> {
    const rows = await this.prisma.db.$queryRaw<{ ma_nguoi: bigint; ten_vai_tro: string }[]>`
      SELECT n.ma_nguoi, v.ten_vai_tro
      FROM taikhoan t
      JOIN nguoi n ON n.ma_nguoi = t.ma_nguoi
      JOIN vaitro v ON v.ma_vai_tro = t.ma_vai_tro
      WHERE n.ma_nguoi = ${toDbId(userId)}
        AND t.trang_thai_hoat_dong = TRUE
      ORDER BY t.ma_tai_khoan ASC
      LIMIT 1`;
    return rows[0] ? { user_id: Number(rows[0].ma_nguoi), role_name: rows[0].ten_vai_tro } : null;
  }

  async createAas7(input: CreateAas7Input): Promise<Aas7ScoreData | null> {
    const recordId = toDbId(input.medicalRecordId);
    let maHoSoMan: bigint | null = null;
    if (input.loaiBenhAn === 'MAN') {
      const chronicRows = await this.prisma.db.$queryRaw<{ ok: number }[]>`
        SELECT 1 AS ok FROM benhanmaydayman WHERE ma_ho_so = ${recordId} LIMIT 1`;
      if (chronicRows[0]) maHoSoMan = recordId;
    }

    const rows = await this.prisma.db.$queryRaw<Aas7Row[]>`
      INSERT INTO nhatkyaashangngay (
        ma_benh_nhan,
        ma_ho_so_man,
        ngay_theo_doi,
        co_dot_sung_phu,
        thoi_diem_xuat_hien,
        muc_kho_chiu,
        han_che_hoat_dong,
        anh_huong_ngoai_hinh,
        do_nang_tong_the
      ) VALUES (
        ${toDbId(input.patientId)},
        ${maHoSoMan},
        ${input.scoreDate}::date,
        ${input.hasSwelling},
        ${input.onsetTime},
        ${input.discomfortScore},
        ${input.activityImpactScore},
        ${input.appearanceImpactScore},
        ${input.overallSeverityScore}
      )
      ON CONFLICT (ma_benh_nhan, ngay_theo_doi) DO NOTHING
      RETURNING
        ma_nhat_ky_aas AS id,
        ma_benh_nhan AS patient_id,
        ma_ho_so_man AS medical_record_id,
        ngay_theo_doi::text AS score_date,
        co_dot_sung_phu AS has_swelling,
        thoi_diem_xuat_hien AS onset_time,
        muc_kho_chiu AS discomfort_score,
        han_che_hoat_dong AS activity_impact_score,
        anh_huong_ngoai_hinh AS appearance_impact_score,
        do_nang_tong_the AS overall_severity_score,
        diem_aas_ngay AS daily_score,
        thoi_diem_cap_nhat AS updated_at`;
    return rows[0] ? toAas7(rows[0]) : null;
  }

  async listAas7ByPatient(patientId: number): Promise<Aas7ScoreData[]> {
    const rows = await this.prisma.db.$queryRaw<Aas7Row[]>`
      SELECT
        a.ma_nhat_ky_aas AS id,
        a.ma_benh_nhan AS patient_id,
        a.ma_ho_so_man AS medical_record_id,
        a.ngay_theo_doi::text AS score_date,
        a.co_dot_sung_phu AS has_swelling,
        a.thoi_diem_xuat_hien AS onset_time,
        a.muc_kho_chiu AS discomfort_score,
        a.han_che_hoat_dong AS activity_impact_score,
        a.anh_huong_ngoai_hinh AS appearance_impact_score,
        a.do_nang_tong_the AS overall_severity_score,
        a.diem_aas_ngay AS daily_score,
        a.thoi_diem_cap_nhat AS updated_at
      FROM nhatkyaashangngay a
      WHERE a.ma_benh_nhan = ${toDbId(patientId)}
      ORDER BY a.ngay_theo_doi DESC, a.ma_nhat_ky_aas DESC`;
    return rows.map(toAas7);
  }

  async listAas7InRange(
    patientId: number,
    startDate: string,
    endDate: string,
  ): Promise<Aas7ScoreData[]> {
    const rows = await this.prisma.db.$queryRaw<Aas7Row[]>`
      SELECT
        a.ma_nhat_ky_aas AS id,
        a.ma_benh_nhan AS patient_id,
        a.ma_ho_so_man AS medical_record_id,
        a.ngay_theo_doi::text AS score_date,
        a.co_dot_sung_phu AS has_swelling,
        a.thoi_diem_xuat_hien AS onset_time,
        a.muc_kho_chiu AS discomfort_score,
        a.han_che_hoat_dong AS activity_impact_score,
        a.anh_huong_ngoai_hinh AS appearance_impact_score,
        a.do_nang_tong_the AS overall_severity_score,
        a.diem_aas_ngay AS daily_score,
        a.thoi_diem_cap_nhat AS updated_at
      FROM nhatkyaashangngay a
      WHERE a.ma_benh_nhan = ${toDbId(patientId)}
        AND a.ngay_theo_doi >= ${startDate}::date
        AND a.ngay_theo_doi <= ${endDate}::date
      ORDER BY a.ngay_theo_doi ASC`;
    return rows.map(toAas7);
  }
}
