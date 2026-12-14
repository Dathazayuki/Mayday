import {
  ApiError,
  MEDIA_PATHS,
  MEDIA_UPLOAD_FIELD,
  NETWORK_ERROR_CODE,
  SUCCESS_CODES,
  UNAUTHENTICATED_CODES,
  buildUrl,
  type ApiResponse,
  type MediaAttachmentData,
  type UploadAttachmentFields,
  type UserAttachmentItem,
} from '@drmayday/shared';
import { Platform } from 'react-native';
import { apiClient, notifyUnauthenticated } from './api';
import { API_BASE_URL } from './config';
import type { PickedImage } from './image-picker';
import { loadSession } from './session-store';

/** Tải ảnh có thể chậm trên mạng di động nên được chờ lâu hơn mặc định. */
const UPLOAD_TIMEOUT_MS = 60_000;

/** React Native nhận tệp trong FormData dạng { uri, name, type }; phép ép kiểu chỉ nằm ở đây. */
function appendImage(form: FormData, field: string, image: PickedImage): void {
  const uri =
    Platform.OS === 'android' && !/^[a-z][a-z0-9+.-]*:\/\//i.test(image.uri)
      ? `file://${image.uri}`
      : image.uri;
  form.append(field, {
    uri,
    name: image.fileName || 'upload.jpg',
    type: image.mimeType || 'image/jpeg',
  } as never);
}

/**
 * Gửi FormData bằng XMLHttpRequest thay vì fetch + AbortController để tránh lỗi
 * "Network request failed" khi upload multipart trên Expo Go / Android.
 */
async function postFormData<T>(path: string, form: FormData): Promise<T> {
  const url = buildUrl(API_BASE_URL, path);
  const token = (await loadSession())?.token;

  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.timeout = UPLOAD_TIMEOUT_MS;
    xhr.setRequestHeader('Accept', 'application/json');
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.onload = () => {
      let envelope: Partial<ApiResponse<T>>;
      try {
        envelope = JSON.parse(xhr.responseText) as Partial<ApiResponse<T>>;
      } catch {
        reject(new ApiError('9901', 'Internal server error', xhr.status));
        return;
      }

      const code = typeof envelope.code === 'string' ? envelope.code : '9901';
      if ((SUCCESS_CODES as readonly string[]).includes(code)) {
        resolve(envelope.data as T);
        return;
      }

      const error = new ApiError(
        code,
        envelope.message ?? 'Internal server error',
        xhr.status,
        envelope.data,
      );
      if ((UNAUTHENTICATED_CODES as readonly string[]).includes(code)) {
        notifyUnauthenticated();
      }
      reject(error);
    };

    xhr.onerror = (event) => {
      console.warn('[uploadImage] XHR network error:', { url, status: xhr.status, event });
      reject(new ApiError(NETWORK_ERROR_CODE, 'Network request failed', 0, event));
    };

    xhr.ontimeout = () => {
      console.warn('[uploadImage] XHR timeout:', { url, timeoutMs: UPLOAD_TIMEOUT_MS });
      reject(new ApiError(NETWORK_ERROR_CODE, 'Request timed out', 0));
    };

    xhr.send(form);
  });
}

/** img01: tải một ảnh lên kho, có thể gắn với bệnh án. */
export function uploadImage(
  image: PickedImage,
  fields: UploadAttachmentFields = {},
): Promise<MediaAttachmentData> {
  const form = new FormData();
  appendImage(form, MEDIA_UPLOAD_FIELD, image);
  for (const [name, value] of Object.entries(fields)) {
    if (value !== undefined) form.append(name, String(value));
  }
  return postFormData<MediaAttachmentData>(MEDIA_PATHS.upload, form);
}

export function fetchMyAttachments(userId: string): Promise<UserAttachmentItem[]> {
  return apiClient.get<UserAttachmentItem[]>(MEDIA_PATHS.byUser(userId));
}

export function deleteAttachment(id: string): Promise<unknown> {
  return apiClient.delete(MEDIA_PATHS.remove(id));
}
