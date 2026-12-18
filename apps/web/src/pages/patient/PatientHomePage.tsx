import { Button, Col, Row, Typography } from 'antd';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../../auth/useAuth';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';
import { useProfile } from '../../profile/profile-api';

const FEATURES = [
  { to: '/medical-records', title: 'Bệnh án', description: 'Tự khai bệnh án và xem các lần khám.' },
  {
    to: '/uas7',
    title: 'Chấm điểm UAS7',
    description: 'Ghi điểm sẩn, điểm ngứa và xem tổng điểm tuần.',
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
      <Row gutter={[16, 16]}>
        {FEATURES.map(({ to, title, description }) => (
          <Col key={to} xs={24} sm={12} xxl={8}>
            <Panel title={<Link to={to}>{title}</Link>} style={{ height: '100%' }}>
              <Typography.Text type="secondary">{description}</Typography.Text>
            </Panel>
          </Col>
        ))}
      </Row>
    </Page>
  );
}
