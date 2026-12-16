import {
  LIMIT_DEFAULT,
  NOTIFICATION_PATHS,
  type NotificationData,
  type PageResult,
} from '@drmayday/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api';

const NOTIFICATIONS_KEY = ['notifications'] as const;
const REFETCH_MS = 60_000;

/** Trang đầu thông báo (mới nhất trước); tự làm mới mỗi 60 giây khi cửa sổ đang được chú ý. */
const pageKey = (page: number) => [...NOTIFICATIONS_KEY, page] as const;

export function useNotifications(page = 1) {
  return useQuery({
    queryKey: pageKey(page),
    queryFn: () =>
      apiClient.getPage<NotificationData>(NOTIFICATION_PATHS.list, {
        page,
        limit: LIMIT_DEFAULT,
      }),
    // Chuông nằm trong thanh trên của từng Page nên gắn lại mỗi lần đổi trang; dữ liệu coi là mới
    // trong suốt chu kỳ làm mới để việc điều hướng không tạo thêm một lần gọi API.
    staleTime: REFETCH_MS,
    refetchInterval: REFETCH_MS,
    refetchIntervalInBackground: false,
  });
}

/** Đánh dấu đã đọc, cập nhật lạc quan và hoàn lại khi lỗi. */
export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.put<NotificationData>(NOTIFICATION_PATHS.markRead(id)),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: NOTIFICATIONS_KEY });
      const previous = queryClient.getQueriesData<PageResult<NotificationData>>({
        queryKey: NOTIFICATIONS_KEY,
      });
      queryClient.setQueriesData<PageResult<NotificationData>>(
        { queryKey: NOTIFICATIONS_KEY },
        (current) =>
          current && {
            ...current,
            items: current.items.map((n) => (n.id === id ? { ...n, is_read: '1' } : n)),
          },
      );
      return previous;
    },
    onError: (_error, id, previous) => {
      for (const [key, page] of previous ?? []) {
        const original = page?.items.find((item) => item.id === id);
        if (!original) continue;
        queryClient.setQueryData<PageResult<NotificationData>>(
          key,
          (current) =>
            current && {
              ...current,
              items: current.items.map((item) => (item.id === id ? original : item)),
            },
        );
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }),
  });
}

export function useDeleteNotification() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete<unknown>(NOTIFICATION_PATHS.remove(id)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }),
  });
}
