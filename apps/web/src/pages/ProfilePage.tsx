import {
  FIELD_LIMITS,
  GENDER_OPTIONS,
  describeError,
  initials,
  isPatientProfile,
  type PatientProfileData,
  type ProfileData,
} from '@drmayday/shared';
import { UserOutlined } from '@ant-design/icons';
import { Alert, Button, Form, Input, Select, Skeleton, Typography } from 'antd';
import { useState } from 'react';
import { Link } from 'react-router';
import { Page } from '../layout/Page';
import { Panel } from '../layout/Panel';
import { formatDateTime } from '../lib/format-date';
import { PatientEditableFields } from '../profile/PatientEditableFields';
import { useProfile, useUpdateProfile } from '../profile/profile-api';
import { buildProfileChanges, toFormValues, type ProfileFormValues } from '../profile/profile-form';

type Notice = { type: 'success' | 'error' | 'info'; text: string };

function PatientFields({ profile }: { profile: PatientProfileData }) {
  return (
    <>
      <PatientEditableFields />
      <Form.Item label="Lần khám đầu tiên">
        <Typography.Text>
          {profile.first_visit ? formatDateTime(profile.first_visit) : 'Chưa có'}
        </Typography.Text>
      </Form.Item>
    </>
  );
}

function ProfileForm({ profile }: { profile: ProfileData }) {
  const [form] = Form.useForm<ProfileFormValues>();
  const [notice, setNotice] = useState<Notice | null>(null);
  const { mutateAsync, isPending } = useUpdateProfile();
  // Bản chụp lúc khởi tạo form (cập nhật sau khi lưu): mốc so sánh, không đổi theo refetch nền.
  const [initial, setInitial] = useState(() => toFormValues(profile));

  async function handleFinish(values: ProfileFormValues) {
    const changes = buildProfileChanges(initial, values);
    if (Object.keys(changes).length === 0) {
      setNotice({ type: 'info', text: 'Chưa có thay đổi nào để lưu' });
      return;
    }
    try {
      const saved = await mutateAsync(changes);
      const savedValues = toFormValues(saved);
      setInitial(savedValues);
      form.setFieldsValue(savedValues);
      setNotice({ type: 'success', text: 'Đã lưu hồ sơ' });
    } catch (err) {
      setNotice({ type: 'error', text: describeError(err) });
    }
  }

  return (
    <Form<ProfileFormValues>
      form={form}
      layout="vertical"
      initialValues={initial}
      onFinish={handleFinish}
      requiredMark={false}
    >
      {notice && (
        <Alert type={notice.type} showIcon title={notice.text} style={{ marginBottom: 16 }} />
      )}
      <Form.Item
        label="Họ và tên"
        name="full_name"
        rules={[
          { required: true, whitespace: true, message: 'Vui lòng nhập họ và tên' },
          {
            max: FIELD_LIMITS.full_name,
            message: `Họ và tên tối đa ${FIELD_LIMITS.full_name} ký tự`,
          },
        ]}
      >
        <Input maxLength={FIELD_LIMITS.full_name} />
      </Form.Item>
      <Form.Item label="Số điện thoại" htmlFor="profile-phone">
        <Input id="profile-phone" value={profile.phone} disabled />
      </Form.Item>
      <Form.Item label="Giới tính" name="gender">
        <Select allowClear options={[...GENDER_OPTIONS]} />
      </Form.Item>
      {isPatientProfile(profile) && <PatientFields profile={profile} />}
      <Button type="primary" htmlType="submit" loading={isPending}>
        Lưu
      </Button>
    </Form>
  );
}

export function ProfilePage() {
  const { data, error, isPending } = useProfile();

  return (
    <Page
      title="Hồ sơ cá nhân"
      subtitle="Thông tin tài khoản của bạn"
      actions={data && isPatientProfile(data) ? <Link to="/media">Kho ảnh</Link> : undefined}
    >
      <Panel title="Thông tin cá nhân" icon={<UserOutlined />} style={{ maxWidth: 640 }}>
        {isPending && <Skeleton active />}
        {data && (
          <div className="dm-profile-head">
            <span className="dm-avatar dm-avatar--brand dm-avatar--lg" aria-hidden="true">
              {initials(data.full_name)}
            </span>
            <span className="dm-profile-head__text">
              <span className="dm-profile-head__name">{data.full_name}</span>
              <span className="dm-profile-head__sub num">{data.phone}</span>
            </span>
          </div>
        )}
        {error && <Alert type="error" showIcon title={describeError(error)} />}
        {data && <ProfileForm profile={data} />}
      </Panel>
    </Page>
  );
}
