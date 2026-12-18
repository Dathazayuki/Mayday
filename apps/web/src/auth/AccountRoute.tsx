import { isPatientProfile } from '@drmayday/shared';
import { Button, Result, Skeleton } from 'antd';
import type { ReactNode } from 'react';
import { Link, Outlet } from 'react-router';
import { QueryErrorAlert } from '../components/crud/QueryErrorAlert';
import { Page } from '../layout/Page';
import { Panel } from '../layout/Panel';
import { useProfile } from '../profile/profile-api';

type AccountRouteProps = { only: 'patient' | 'staff' } | { patient: ReactNode; staff: ReactNode };

export function AccountRoute(props: AccountRouteProps) {
  const { data, error, refetch } = useProfile();
  if (!data) {
    return (
      <Page title={error ? 'Không tải được hồ sơ tài khoản' : 'Đang tải'}>
        <Panel>
          {error ? (
            <>
              <QueryErrorAlert error={error} />
              <Button onClick={() => void refetch()}>Thử lại</Button>
            </>
          ) : (
            <Skeleton active />
          )}
        </Panel>
      </Page>
    );
  }

  const isPatient = isPatientProfile(data);
  if ('patient' in props) return isPatient ? props.patient : props.staff;
  if ((props.only === 'patient') === isPatient) return <Outlet />;

  return (
    <Page title="Không có quyền truy cập">
      <Panel>
        <Result
          status="403"
          title="403"
          subTitle="Bạn không có quyền truy cập trang này"
          extra={<Link to="/">Về trang chủ</Link>}
        />
      </Panel>
    </Page>
  );
}
