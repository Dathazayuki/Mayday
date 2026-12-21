import type { Aas7ScoreData } from '@drmayday/shared';
import { describe, expect, it, vi } from 'vitest';
import { AppException } from '../common/app.exception.js';
import type { RolesRepository } from '../roles/roles.repository.js';
import type { Aas7Repository } from './aas7.repository.js';
import { Aas7Service } from './aas7.service.js';

const ROLES: Record<number, string> = {
  1: 'admin',
  2: 'bac_si',
  3: 'dieu_duong',
  4: 'benh_nhan',
};

function makeScore(overrides: Partial<Aas7ScoreData> = {}): Aas7ScoreData {
  return {
    id: '1',
    aas7_id: '1',
    patient_id: '7',
    medical_record_id: '101',
    score_date: '2026-12-20',
    has_swelling: true,
    onset_time: 'Sáng',
    discomfort_score: 2,
    activity_impact_score: 1,
    appearance_impact_score: 3,
    overall_severity_score: 2,
    daily_score: 8,
    created_at: '2026-12-20T01:00:00.000Z',
    updated_at: '2026-12-20T01:00:00.000Z',
    ...overrides,
  };
}

function createService(overrides: Partial<Aas7Repository> = {}) {
  const repo = {
    findActiveRecordForPatient: vi.fn().mockResolvedValue({
      medical_record_id: 101,
      status: 'in_progress',
    }),
    findRecord: vi.fn().mockResolvedValue({
      medical_record_id: 101,
      patient_id: 7,
      status: 'in_progress',
      loai_benh_an: 'MAN',
    }),
    findUser: vi.fn().mockResolvedValue({ user_id: 7, role_name: 'benh_nhan' }),
    createAas7: vi.fn().mockImplementation((input) =>
      Promise.resolve(
        makeScore({
          patient_id: String(input.patientId),
          medical_record_id: String(input.medicalRecordId),
          score_date: input.scoreDate,
          has_swelling: input.hasSwelling,
          onset_time: input.onsetTime,
          discomfort_score: input.discomfortScore,
          activity_impact_score: input.activityImpactScore,
          appearance_impact_score: input.appearanceImpactScore,
          overall_severity_score: input.overallSeverityScore,
          daily_score: input.hasSwelling
            ? Number(input.discomfortScore) +
              Number(input.activityImpactScore) +
              Number(input.appearanceImpactScore) +
              Number(input.overallSeverityScore)
            : 0,
        }),
      ),
    ),
    listAas7ByPatient: vi.fn().mockResolvedValue([makeScore()]),
    listAas7InRange: vi.fn().mockResolvedValue([
      makeScore({ score_date: '2026-12-18', has_swelling: false, daily_score: 0 }),
      makeScore({ score_date: '2026-12-19', has_swelling: true, daily_score: 8 }),
      makeScore({ score_date: '2026-12-20', has_swelling: true, daily_score: 12 }),
    ]),
    ...overrides,
  } as unknown as Aas7Repository;

  const roles = {
    findById: vi.fn((id: number) =>
      Promise.resolve(ROLES[id] ? { role_id: id, name: ROLES[id] } : null),
    ),
  } as unknown as RolesRepository;

  return { service: new Aas7Service(repo, roles), repo };
}

async function expectAppCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ code });
}

describe('Aas7Service', () => {
  it('checkEligibility returns active record for patient and rejects staff', async () => {
    const { service } = createService();
    await expect(service.checkEligibility(7, 4)).resolves.toEqual({
      eligible: 'true',
      medical_record_id: '101',
    });
    await expectAppCode(service.checkEligibility(2, 2), '3104');
    await expectAppCode(service.checkEligibility(7, 4, '8'), '3106');
  });

  it('checkEligibility returns false when no active record exists', async () => {
    const { service } = createService({
      findActiveRecordForPatient: vi.fn().mockResolvedValue(null),
    });
    await expect(service.checkEligibility(7, 4)).resolves.toEqual({
      eligible: 'false',
      medical_record_id: null,
    });
  });

  it('createAas7 saves no-swelling entry with null scores and onset_time', async () => {
    const { service, repo } = createService();
    const res = await service.createAas7(7, 4, {
      medical_record_id: '101',
      score_date: '2026-12-20',
      has_swelling: false,
      onset_time: 'Should be cleared',
      discomfort_score: 3,
    });
    expect(repo.createAas7).toHaveBeenCalledWith(
      expect.objectContaining({
        hasSwelling: false,
        onsetTime: null,
        discomfortScore: null,
        activityImpactScore: null,
        appearanceImpactScore: null,
        overallSeverityScore: null,
      }),
    );
    expect(res.daily_score).toBe(0);
  });

  it('createAas7 saves swelling entry accepting number or string scores', async () => {
    const { service } = createService();
    const res = await service.createAas7(7, 4, {
      medical_record_id: '101',
      score_date: '2026-12-20',
      has_swelling: true,
      onset_time: '  Sáng, 2 giờ  ',
      discomfort_score: 2,
      activity_impact_score: '1',
      appearance_impact_score: 3,
      overall_severity_score: '2',
    });
    expect(res.onset_time).toBe('Sáng, 2 giờ');
    expect(res.daily_score).toBe(8);
  });

  it('createAas7 throws 5002 on duplicate date', async () => {
    const { service } = createService({
      createAas7: vi.fn().mockResolvedValue(null),
    });
    await expectAppCode(
      service.createAas7(7, 4, {
        medical_record_id: '101',
        score_date: '2026-12-20',
        has_swelling: false,
      }),
      '5002',
    );
  });

  it('createAas7 validates required and out-of-range scores when has_swelling is true', async () => {
    const { service } = createService();
    await expectAppCode(
      service.createAas7(7, 4, {
        medical_record_id: '101',
        score_date: '2026-12-20',
        has_swelling: true,
        discomfort_score: 1,
      }),
      '2001',
    );
    await expectAppCode(
      service.createAas7(7, 4, {
        medical_record_id: '101',
        score_date: '2026-12-20',
        has_swelling: true,
        discomfort_score: 4,
        activity_impact_score: 1,
        appearance_impact_score: 1,
        overall_severity_score: 1,
      }),
      '2003',
    );
    await expect(
      service.createAas7(7, 4, {
        medical_record_id: '101',
        score_date: '2026-12-20',
        has_swelling: true,
        onset_time: '<script>x</script>',
        discomfort_score: 1,
        activity_impact_score: 1,
        appearance_impact_score: 1,
        overall_severity_score: 1,
      }),
    ).rejects.toBeInstanceOf(AppException);
  });

  it('allows doctor to view patient history and blocks another patient with 3106', async () => {
    const { service } = createService();
    await expect(service.listAas7ByPatient(2, 2, '7')).resolves.toHaveLength(1);
    await expectAppCode(service.listAas7ByPatient(9, 4, '7'), '3106');
  });

  it('calculates weekly summary and swelling_days', async () => {
    const { service } = createService();
    const week = await service.getAas7Week(2, 2, '7', '2026-12-15');
    expect(week.start_date).toBe('2026-12-15');
    expect(week.end_date).toBe('2026-12-21');
    expect(week.week_score).toBe('20');
    expect(week.severity_label).toBe('Nhẹ');
    expect(week.completed_days).toBe('3');
    expect(week.swelling_days).toBe('2');
    expect(week.daily_scores).toHaveLength(3);
  });
});
