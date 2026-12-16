import { LIMIT_DEFAULT } from '@drmayday/shared';
import { Button, Pagination } from 'antd';
import { useState } from 'react';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { usePageClamp } from '../../components/crud/use-page-clamp';
import { NotificationList } from '../../layout/NotificationBell';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';
import { useNotifications } from '../../notifications/notifications-api';

export function PatientNotificationsPage() {
  const [page, setPage] = useState(1);
  const notifications = useNotifications(page);
  usePageClamp({ ...notifications, page, limit: LIMIT_DEFAULT, setPage });
  return (
    <Page title="Thông báo">
      <Panel>
        <QueryErrorAlert error={notifications.error} />
        {notifications.isError && (
          <Button onClick={() => void notifications.refetch()}>Thử lại</Button>
        )}
        {(notifications.isPending || notifications.data) && (
          <NotificationList
            items={notifications.data?.items ?? []}
            loading={notifications.isPending}
          />
        )}
        {notifications.data && notifications.data.total > LIMIT_DEFAULT && (
          <Pagination
            current={page}
            total={notifications.data.total}
            pageSize={LIMIT_DEFAULT}
            onChange={setPage}
            showSizeChanger={false}
            style={{ marginTop: 16 }}
          />
        )}
      </Panel>
    </Page>
  );
}
