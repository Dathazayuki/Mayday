import { CompassOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { Link } from 'react-router';
import { EmptyState } from '../components/EmptyState';
import { Page } from '../layout/Page';
import { Panel } from '../layout/Panel';

export function NotFoundPage() {
  return (
    <Page title="Không tìm thấy trang">
      <Panel>
        <EmptyState
          icon={<CompassOutlined />}
          title="Không tìm thấy trang (404)"
          description="Đường dẫn không tồn tại hoặc đã bị gỡ."
          action={
            <Link to="/">
              <Button type="primary">Về trang tổng quan</Button>
            </Link>
          }
        />
      </Panel>
    </Page>
  );
}
