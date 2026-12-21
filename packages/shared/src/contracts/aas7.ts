/** GET /api/v1/aas7-scores/eligibility */
export interface Aas7EligibilityData {
  eligible: 'true' | 'false';
  medical_record_id?: string | null;
}

/** POST /api/v1/aas7-scores — nhật ký phù mạch hằng ngày (bảng nhatkyaashangngay). */
export interface CreateAas7ScoreRequest {
  medical_record_id: string;
  score_date: string;
  has_swelling: boolean;
  onset_time?: string | null;
  discomfort_score?: number | string | null;
  activity_impact_score?: number | string | null;
  appearance_impact_score?: number | string | null;
  overall_severity_score?: number | string | null;
}

/** Bản ghi nhật ký AAS hằng ngày (điểm ngày 0..12 do PostgreSQL tính tự động). */
export interface Aas7ScoreData {
  id: string;
  aas7_id: string;
  patient_id: string;
  medical_record_id: string | null;
  score_date: string;
  has_swelling: boolean;
  onset_time: string | null;
  discomfort_score: number | null;
  activity_impact_score: number | null;
  appearance_impact_score: number | null;
  overall_severity_score: number | null;
  daily_score: number;
  created_at: string;
  updated_at: string;
}

/** GET /api/v1/aas7-scores/week/:patientId */
export interface Aas7WeekData {
  patient_id: string;
  start_date: string;
  end_date: string;
  week_score: string;
  severity_label: string;
  completed_days: string;
  swelling_days: string;
  daily_scores?: Aas7ScoreData[];
}
