import {
  describeError,
  isValidVietnamPhone,
  PASSWORD_MIN_LENGTH,
  type ForgotPasswordRequest,
  type ResetPasswordRequest,
} from '@drmayday/shared';
import { LockOutlined, PhoneOutlined, SafetyOutlined } from '@ant-design/icons';
import { Alert, Button, Form, Input } from 'antd';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { apiClient } from '../api';
import { PASSWORD_RESET_NOTICE } from '../auth/login-state';
import { AuthLayout } from '../layout/AuthLayout';

/** Quên mật khẩu & đặt lại mật khẩu bằng OTP (SLIDE2: forgot-password + reset-password). */
export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleRequestOtp(values: ForgotPasswordRequest) {
    setError(null);
    setSubmitting(true);
    try {
      await apiClient.post('/auth/forgot-password', values);
      setPhone(values.phone);
      setStep('reset');
    } catch (err) {
      setError(describeError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReset(values: Omit<ResetPasswordRequest, 'phone'>) {
    setError(null);
    setSubmitting(true);
    try {
      await apiClient.post('/auth/reset-password', { phone, ...values });
      navigate('/login', {
        replace: true,
        state: { notice: PASSWORD_RESET_NOTICE },
      });
    } catch (err) {
      setError(describeError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title={step === 'request' ? 'Quên mật khẩu' : 'Đặt lại mật khẩu'}
      subtitle={
        step === 'request'
          ? 'Nhập số điện thoại để nhận mã OTP khôi phục mật khẩu'
          : `Nhập mã OTP đã gửi tới ${phone} và mật khẩu mới`
      }
      footer={<Link to="/login">Quay lại đăng nhập</Link>}
    >
      {error && <Alert className="dm-auth__alert" type="error" showIcon title={error} />}
      {step === 'request' ? (
        <Form<ForgotPasswordRequest>
          layout="vertical"
          onFinish={(values) => void handleRequestOtp(values)}
          requiredMark={false}
          size="large"
        >
          <Form.Item
            label="Số điện thoại"
            name="phone"
            rules={[
              { required: true, message: 'Vui lòng nhập số điện thoại' },
              {
                validator: (_, value: string | undefined) =>
                  !value || isValidVietnamPhone(value)
                    ? Promise.resolve()
                    : Promise.reject(
                        new Error('Số điện thoại không đúng định dạng (VD: 0912345678)'),
                      ),
              },
            ]}
          >
            <Input prefix={<PhoneOutlined />} inputMode="tel" placeholder="0912345678" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={submitting}>
            Gửi mã OTP
          </Button>
        </Form>
      ) : (
        <Form<Omit<ResetPasswordRequest, 'phone'>>
          layout="vertical"
          onFinish={(values) => void handleReset(values)}
          requiredMark={false}
          size="large"
        >
          <Form.Item
            label="Mã OTP (6 chữ số)"
            name="otp"
            rules={[
              { required: true, message: 'Vui lòng nhập mã OTP' },
              { pattern: /^\d{6}$/, message: 'Mã OTP gồm 6 chữ số' },
            ]}
          >
            <Input
              prefix={<SafetyOutlined />}
              inputMode="numeric"
              maxLength={6}
              placeholder="123456"
            />
          </Form.Item>
          <Form.Item
            label="Mật khẩu mới"
            name="new_password"
            rules={[
              { required: true, message: 'Vui lòng nhập mật khẩu mới' },
              {
                min: PASSWORD_MIN_LENGTH,
                message: `Mật khẩu tối thiểu ${PASSWORD_MIN_LENGTH} ký tự`,
              },
            ]}
          >
            <Input.Password prefix={<LockOutlined />} autoComplete="new-password" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={submitting}>
            Đặt lại mật khẩu
          </Button>
        </Form>
      )}
    </AuthLayout>
  );
}
