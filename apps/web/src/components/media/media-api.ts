import {
  MEDIA_PATHS,
  MEDIA_UPLOAD_FIELD,
  type MediaAttachmentData,
  type UserAttachmentItem,
} from '@drmayday/shared';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api';

export const MEDIA_KEY = ['image-attachments'] as const;

export function useUserAttachments(userId: number) {
  return useQuery({
    queryKey: [...MEDIA_KEY, userId],
    queryFn: () => apiClient.get<UserAttachmentItem[]>(MEDIA_PATHS.byUser(userId)),
  });
}

export function uploadRecordImage(file: File, recordId: string, clinical: boolean) {
  const body = new FormData();
  body.append(MEDIA_UPLOAD_FIELD, file);
  body.append('medical_record_id', recordId);
  if (clinical) body.append('record_source', 'clinical');
  return apiClient.post<MediaAttachmentData>(MEDIA_PATHS.upload, body, { timeoutMs: 60_000 });
}
