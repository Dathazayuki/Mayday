import { type SignupRequest, type SignupResponseData } from '@drmayday/shared';
import { Button, Form, Input } from 'antd';
import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { apiClient } from '../api';
import { SIGNUP_NOTICE, type LoginLocationState } from '../auth/login-state';
import { useAuth } from '../auth/useAuth';
import { AccountFields } from '../components/account/AccountFields';
import { QueryErrorAlert } from '../components/crud/QueryErrorAlert';
import { Panel } from '../layout/Panel';

export function SignupPage() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) return <Navigate to="/" replace />;

  async function submit({ full_name, phone, password, gender }: SignupRequest) {
    setError(null);
    setSubmitting(true);
    try {
      const loginPhone = phone.trim();
      await apiClient.post<SignupResponseData>('/auth/signup', {
        full_name: full_name.trim(),
        phone: loginPhone,
        password,
        gender,
      } satisfies SignupRequest);
      navigate('/login', {
        replace: true,
        state: { notice: SIGNUP_NOTICE, phone: loginPhone } satisfies LoginLocationState,
      });
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="dm-login">
      <Panel className="dm-login__card">
        <div className="dm-brand">
          Dr<span>MayDay</span>
        </div>
        <h1 className="dm-login__sub">Đăng ký tài khoản bệnh nhân</h1>
        <QueryErrorAlert error={error} />
        <Form<SignupRequest & { confirm_password: string }>
          layout="vertical"
          onFinish={submit}
          size="large"
        >
          <AccountFields withCredentials />
          <Form.Item
            name="confirm_password"
            label="Nhập lại mật khẩu"
            dependencies={['password']}
            rules={[
              { required: true, message: 'Vui lòng nhập lại mật khẩu' },
              ({ getFieldValue }) => ({
                validator: (_, value: string | undefined) =>
                  !value || value === getFieldValue('password')
                    ? Promise.resolve()
                    : Promise.reject(new Error('Mật khẩu nhập lại không khớp')),
              }),
            ]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          <Button block type="primary" htmlType="submit" loading={submitting}>
            Đăng ký
          </Button>
        </Form>
        <p style={{ textAlign: 'center', marginBottom: 0 }}>
          <Link to="/login">Quay lại đăng nhập</Link>
        </p>
      </Panel>
    </div>
  );
}
