import { KeyOutlined, SafetyCertificateOutlined, UserSwitchOutlined } from '@ant-design/icons';
import { Tabs } from 'antd';
import { AssignmentTab } from './roles/AssignmentTab';
import { PermissionsTab } from './roles/PermissionsTab';
import { RolesTab } from './roles/RolesTab';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';

export function RolesPage() {
  return (
    <Page title="Vai trò và quyền hạn" subtitle="Vai trò, quyền hạn và phân quyền cho nhân viên">
      <Panel>
        <Tabs
          items={[
            {
              key: 'roles',
              label: 'Vai trò',
              icon: <SafetyCertificateOutlined aria-hidden />,
              children: <RolesTab />,
            },
            {
              key: 'permissions',
              label: 'Quyền hạn',
              icon: <KeyOutlined aria-hidden />,
              children: <PermissionsTab />,
            },
            {
              key: 'assignment',
              label: 'Phân quyền',
              icon: <UserSwitchOutlined aria-hidden />,
              children: <AssignmentTab />,
            },
          ]}
        />
      </Panel>
    </Page>
  );
}
