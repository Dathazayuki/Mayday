export const AAS7_SCORE_MIN = 0;
export const AAS7_SCORE_MAX = 3;
export const AAS7_DAILY_MAX = 12;
export const AAS7_WEEK_DAYS = 7;
export const AAS7_DIARY_WEEK_MAX = 84;
export const AAS7_ONSET_MAX_LENGTH = 50;

export const AAS7_FIELD_LABELS = {
  discomfort_score: 'Mức độ khó chịu',
  activity_impact_score: 'Hạn chế hoạt động',
  appearance_impact_score: 'Ảnh hưởng ngoại hình',
  overall_severity_score: 'Độ nặng tổng thể',
} as const;

export type Aas7ScoreField = keyof typeof AAS7_FIELD_LABELS;

export const AAS7_LEVEL_LABELS: Readonly<Record<number, string>> = {
  0: 'Không có',
  1: 'Nhẹ',
  2: 'Vừa',
  3: 'Nặng',
};

export const AAS7_SEVERITY_TONES: Readonly<Record<string, 'green' | 'amber' | 'red'>> = {
  'Không có': 'green',
  Nhẹ: 'green',
  'Trung bình': 'amber',
  Nặng: 'red',
};

/** Điểm hợp lệ 0..3, nhận số nguyên hoặc chuỗi số "0".."3". */
export function isValidAas7Score(value: unknown): boolean {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= AAS7_SCORE_MIN && value <= AAS7_SCORE_MAX;
  }
  return typeof value === 'string' && /^[0-3]$/.test(value);
}

/** Tính điểm AAS trong ngày (0..12): không có đợt sưng phù thì luôn là 0. */
export function aas7DailyScore(
  hasSwelling: boolean,
  scores?: Partial<Record<Aas7ScoreField, number | string | null>>,
): number {
  if (!hasSwelling) return 0;
  return (
    Number(scores?.discomfort_score ?? 0) +
    Number(scores?.activity_impact_score ?? 0) +
    Number(scores?.appearance_impact_score ?? 0) +
    Number(scores?.overall_severity_score ?? 0)
  );
}

/** Nhãn mức độ tuần theo điểm nhật ký AAS7 (thang 0..84 = 7 ngày × 4 mục × 3 điểm). */
export function aas7SeverityLabel(weekScore: number): string {
  if (!Number.isInteger(weekScore) || weekScore < 0 || weekScore > AAS7_DIARY_WEEK_MAX) {
    throw new RangeError(`Điểm AAS7 tuần không hợp lệ: ${weekScore}`);
  }
  if (weekScore === 0) return 'Không có';
  if (weekScore <= 28) return 'Nhẹ';
  if (weekScore <= 56) return 'Trung bình';
  return 'Nặng';
}
