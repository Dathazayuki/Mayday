import { ApartmentOutlined, AppstoreOutlined, BankOutlined } from '@ant-design/icons';
import { Tabs } from 'antd';
import { BranchesTab } from './facilities/BranchesTab';
import { DepartmentsTab } from './facilities/DepartmentsTab';
import { RoomsTab } from './facilities/RoomsTab';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';

export function FacilitiesPage() {
  return (
    <Page title="Cơ sở vật chất" subtitle="Chi nhánh, khoa / phòng ban và phòng khám">
      <Panel>
        <Tabs
          items={[
            {
              key: 'branches',
              label: 'Chi nhánh',
              icon: <BankOutlined aria-hidden />,
              children: <BranchesTab />,
            },
            {
              key: 'departments',
              label: 'Khoa / Phòng ban',
              icon: <ApartmentOutlined aria-hidden />,
              children: <DepartmentsTab />,
            },
            {
              key: 'rooms',
              label: 'Phòng',
              icon: <AppstoreOutlined aria-hidden />,
              children: <RoomsTab />,
            },
          ]}
        />
      </Panel>
    </Page>
  );
}
