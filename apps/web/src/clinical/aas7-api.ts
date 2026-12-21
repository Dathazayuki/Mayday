import type {
  Aas7EligibilityData,
  Aas7ScoreData,
  Aas7WeekData,
  CreateAas7ScoreRequest,
} from '@drmayday/shared';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../api';
import { useInvalidatingMutation } from '../components/crud/use-invalidating-mutation';

const AAS7_KEY = ['aas7-scores'] as const;

const isValidPatientId = (patientId: number) => Number.isInteger(patientId) && patientId > 0;

export function useAas7Eligibility() {
  return useQuery({
    queryKey: [...AAS7_KEY, 'eligibility'],
    queryFn: () => apiClient.get<Aas7EligibilityData>('/aas7-scores/eligibility'),
  });
}

export const useSubmitAas7 = () =>
  useInvalidatingMutation([AAS7_KEY], (request: CreateAas7ScoreRequest) =>
    apiClient.post<Aas7ScoreData>('/aas7-scores', request),
  );

/** Lịch sử nhật ký AAS7 của bệnh nhân, mới nhất trước. */
export function usePatientAas7History(patientId: number) {
  return useQuery({
    queryKey: [...AAS7_KEY, 'patient', patientId],
    queryFn: () => apiClient.get<Aas7ScoreData[]>(`/aas7-scores/patient/${patientId}`),
    enabled: isValidPatientId(patientId),
  });
}

/** Tổng điểm nhật ký AAS7 trong 7 ngày gần nhất. */
export function useAas7Week(patientId: number) {
  return useQuery({
    queryKey: [...AAS7_KEY, 'week', patientId],
    queryFn: () => apiClient.get<Aas7WeekData>(`/aas7-scores/week/${patientId}`),
    enabled: isValidPatientId(patientId),
  });
}
