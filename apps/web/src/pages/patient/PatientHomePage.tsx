import { RightOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../../auth/useAuth';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';
import { useProfile } from '../../profile/profile-api';
import { PatientRecordList } from './PatientRecordsPage';

const FEATURES = [
  { to: '/medical-records', title: 'Bệnh án', description: 'Tự khai bệnh án và xem các lần khám.' },
  {
    to: '/uas7',
    title: 'Chấm điểm UAS7',
    description: 'Ghi điểm sẩn, điểm ngứa và xem tổng điểm tuần.',
  },
  {
    to: '/aas7',
    title: 'Chấm điểm AAS7',
    description: 'Theo dõi đợt sưng phù (phù mạch) hằng ngày và tổng điểm tuần.',
  },
  {
    to: '/lesions',
    title: 'Tổn thương da',
    description: 'Ghi lại các đợt tổn thương, vị trí và ảnh theo từng mốc.',
  },
  {
    to: '/notifications',
    title: 'Thông báo',
    description: 'Xem các cập nhật về bệnh án và quá trình điều trị.',
  },
  {
    to: '/profile',
    title: 'Hồ sơ cá nhân',
    description: 'Cập nhật thông tin liên hệ và bảo hiểm.',
  },
  { to: '/media', title: 'Kho ảnh', description: 'Xem và quản lý ảnh đã tải lên.' },
];

export function PatientHomePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data } = useProfile();
  const name = data?.full_name ?? user?.full_name;
  return (
    <Page
      title="Trang chủ"
      subtitle={name ? `Xin chào, ${name}` : undefined}
      actions={
        <Button type="primary" onClick={() => navigate('/medical-records/new')}>
          Tạo bệnh án
        </Button>
      }
    >
      <PatientRecordList recent />
      <Panel title="Tiện ích">
        <nav aria-label="Tiện ích" className="dm-patient-services">
          {FEATURES.map(({ to, title, description }) => (
            <Link key={to} to={to} aria-label={title}>
              <strong>{title}</strong>
              <span>{description}</span>
              <RightOutlined aria-hidden />
            </Link>
          ))}
        </nav>
      </Panel>
    </Page>
  );
}
