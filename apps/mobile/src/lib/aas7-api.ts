import type {
  Aas7EligibilityData,
  Aas7ScoreData,
  Aas7WeekData,
  CreateAas7ScoreRequest,
} from '@drmayday/shared';
import { apiClient } from './api';

const BASE = '/aas7-scores';

export function fetchAas7Eligibility(): Promise<Aas7EligibilityData> {
  return apiClient.get<Aas7EligibilityData>(`${BASE}/eligibility`);
}

export function submitAas7Score(request: CreateAas7ScoreRequest): Promise<Aas7ScoreData> {
  return apiClient.post<Aas7ScoreData>(BASE, request);
}

export function fetchAas7History(patientId: number): Promise<Aas7ScoreData[]> {
  return apiClient.get<Aas7ScoreData[]>(`${BASE}/patient/${patientId}`);
}

export function fetchAas7Week(patientId: number): Promise<Aas7WeekData> {
  return apiClient.get<Aas7WeekData>(`${BASE}/week/${patientId}`);
}
