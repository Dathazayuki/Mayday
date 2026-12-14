import type { CreatePrescriptionRequest, PrescriptionData } from '@drmayday/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api';

const issuedKey = (recordId: number) => ['prescriptions', 'issued', recordId] as const;

/** Đơn thuốc của bệnh án (GET /prescriptions/record/:record_id). */
export function useIssuedPrescription(recordId: number) {
  return useQuery<PrescriptionData | null>({
    queryKey: issuedKey(recordId),
    queryFn: () => apiClient.get<PrescriptionData | null>(`/prescriptions/record/${recordId}`),
  });
}

/** Kê đơn; thành công thì cập nhật ngay đơn vừa kê vào cache. */
export function useCreatePrescription(recordId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreatePrescriptionRequest) =>
      apiClient.post<PrescriptionData>('/prescriptions', body),
    onSuccess: (data) => queryClient.setQueryData(issuedKey(recordId), data),
  });
}
