import { RocketOutlined } from '@ant-design/icons';
import { EmptyState } from '../components/EmptyState';
import { Page } from '../layout/Page';
import { Panel } from '../layout/Panel';

export function ComingSoonPage({ title }: { title: string }) {
  return (
    <Page title={title}>
      <Panel>
        <EmptyState
          icon={<RocketOutlined />}
          title="Chức năng đang được phát triển."
          description="Màn này sẽ có trong phiên bản tiếp theo."
        />
      </Panel>
    </Page>
  );
}
