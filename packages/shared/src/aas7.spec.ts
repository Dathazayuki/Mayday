import { describe, expect, it } from 'vitest';
import {
  AAS7_DAILY_MAX,
  AAS7_DIARY_WEEK_MAX,
  AAS7_FIELD_LABELS,
  AAS7_LEVEL_LABELS,
  AAS7_ONSET_MAX_LENGTH,
  AAS7_SCORE_MAX,
  AAS7_SCORE_MIN,
  AAS7_SEVERITY_TONES,
  AAS7_WEEK_DAYS,
  aas7DailyScore,
  aas7SeverityLabel,
  isValidAas7Score,
} from './aas7.js';

describe('aas7 helpers', () => {
  it('defines expected constants and labels', () => {
    expect(AAS7_SCORE_MIN).toBe(0);
    expect(AAS7_SCORE_MAX).toBe(3);
    expect(AAS7_DAILY_MAX).toBe(12);
    expect(AAS7_WEEK_DAYS).toBe(7);
    expect(AAS7_DIARY_WEEK_MAX).toBe(84);
    expect(AAS7_ONSET_MAX_LENGTH).toBe(50);
    expect(Object.keys(AAS7_FIELD_LABELS)).toEqual([
      'discomfort_score',
      'activity_impact_score',
      'appearance_impact_score',
      'overall_severity_score',
    ]);
    expect(AAS7_LEVEL_LABELS[0]).toBe('Không có');
    expect(AAS7_LEVEL_LABELS[3]).toBe('Nặng');
    expect(AAS7_SEVERITY_TONES.Nặng).toBe('red');
  });

  it('validates score values 0..3 as integer or digit string', () => {
    for (const v of [0, 1, 2, 3, '0', '1', '2', '3']) {
      expect(isValidAas7Score(v)).toBe(true);
    }
    for (const v of [-1, 4, 1.5, '-1', '4', '01', ' 1', '', null, undefined, true, NaN]) {
      expect(isValidAas7Score(v)).toBe(false);
    }
  });

  it('computes daily score respecting hasSwelling flag', () => {
    expect(
      aas7DailyScore(false, {
        discomfort_score: 3,
        activity_impact_score: 3,
        appearance_impact_score: 3,
        overall_severity_score: 3,
      }),
    ).toBe(0);

    expect(
      aas7DailyScore(true, {
        discomfort_score: 2,
        activity_impact_score: '1',
        appearance_impact_score: 3,
        overall_severity_score: '0',
      }),
    ).toBe(6);

    expect(aas7DailyScore(true)).toBe(0);
  });

  it('maps weekly score 0..84 to severity labels and rejects out-of-range', () => {
    expect(aas7SeverityLabel(0)).toBe('Không có');
    expect(aas7SeverityLabel(1)).toBe('Nhẹ');
    expect(aas7SeverityLabel(28)).toBe('Nhẹ');
    expect(aas7SeverityLabel(29)).toBe('Trung bình');
    expect(aas7SeverityLabel(56)).toBe('Trung bình');
    expect(aas7SeverityLabel(57)).toBe('Nặng');
    expect(aas7SeverityLabel(84)).toBe('Nặng');

    expect(() => aas7SeverityLabel(-1)).toThrow(RangeError);
    expect(() => aas7SeverityLabel(85)).toThrow(RangeError);
    expect(() => aas7SeverityLabel(12.5)).toThrow(RangeError);
  });
});
