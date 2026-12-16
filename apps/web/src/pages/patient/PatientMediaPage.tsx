import { ApiError, MEDIA_PATHS } from '@drmayday/shared';
import { Alert, Button, Empty, Popconfirm, Skeleton, Space } from 'antd';
import { apiClient } from '../../api';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { useInvalidatingMutation } from '../../components/crud/use-invalidating-mutation';
import { AuthorizedImage } from '../../components/media/AuthorizedImage';
import { MEDIA_KEY, useUserAttachments } from '../../components/media/media-api';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';
import { formatDateTime } from '../../lib/format-date';
import { usePatientUserId } from './patient-session';

export function PatientMediaPage() {
  const media = useUserAttachments(usePatientUserId());
  const remove = useInvalidatingMutation([MEDIA_KEY], (id: string) =>
    apiClient.delete(MEDIA_PATHS.remove(id)),
  );
  const inUse =
    remove.error instanceof ApiError &&
    (remove.error.code === '3101' ||
      (remove.error.code === '2003' && remove.error.httpStatus === 409));
  return (
    <Page title="Kho ảnh">
      <Panel>
        <QueryErrorAlert error={media.error} />
        {media.isError && <Button onClick={() => void media.refetch()}>Thử lại</Button>}
        {inUse ? (
          <Alert
            showIcon
            type="error"
            title="Ảnh đang được dùng trong nhật ký tổn thương. Hãy xoá ảnh khỏi nhật ký trước."
          />
        ) : (
          <QueryErrorAlert error={remove.error} />
        )}
        {media.isPending && <Skeleton active />}
        {media.data?.length === 0 && <Empty description="Kho ảnh của bạn đang trống" />}
        <Space wrap align="start" size="large" style={{ marginTop: 8 }}>
          {media.data?.map((image) => (
            <Space key={image.id} orientation="vertical" size="small">
              <AuthorizedImage
                fileUrl={image.file_url}
                alt={`Ảnh tải lên ${formatDateTime(image.created_at)}`}
                width={144}
                height={144}
              />
              <Popconfirm
                title="Xoá ảnh khỏi kho?"
                description="Ảnh đã xoá không thể khôi phục."
                okText="Xoá"
                cancelText="Quay lại"
                okButtonProps={{ danger: true }}
                onConfirm={() => remove.mutateAsync(image.id).catch(() => undefined)}
              >
                <Button
                  size="small"
                  danger
                  disabled={remove.isPending}
                  loading={remove.isPending && remove.variables === image.id}
                >
                  Xoá ảnh
                </Button>
              </Popconfirm>
            </Space>
          ))}
        </Space>
      </Panel>
    </Page>
  );
}
