import { LockOutlined } from '@ant-design/icons';
import { Spin } from 'antd';
import { Outlet } from 'react-router';
import { EmptyState } from '../components/EmptyState';
import { Page } from '../layout/Page';
import { Panel } from '../layout/Panel';
import { useIsAdmin } from './use-is-admin';

/** Bọc các route /admin/*: đang xác định vai trò thì chờ, không phải admin thì báo 403. Cả hai nhánh vẫn qua Page để giữ thanh trên (menu, tài khoản). */
export function RequireAdmin() {
  const isAdmin = useIsAdmin();
  if (isAdmin === undefined) {
    return (
      <Page title="Đang tải">
        <Spin size="large" className="dm-page-spin" />
      </Page>
    );
  }
  if (!isAdmin) {
    return (
      <Page title="Không có quyền truy cập">
        <Panel>
          <EmptyState
            icon={<LockOutlined />}
            title="Bạn không có quyền truy cập trang này"
            description="Trang này chỉ dành cho quản trị viên (mã 403)."
          />
        </Panel>
      </Page>
    );
  }
  return <Outlet />;
}
