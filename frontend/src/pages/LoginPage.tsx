import { useState } from 'react';
import { Alert, Button, Card, Form, Input, Typography } from 'antd';
import { LockOutlined, UserOutlined } from '@ant-design/icons';
import { getErrorMessage, setAccessToken } from '../api/client';
import { login } from '../api/auth.api';
import type { LoginRequest, LoginResponse } from '../types/auth';

interface LoginPageProps {
  onLoginSuccess: (response: LoginResponse) => void;
}

export default function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const submit = async (payload: LoginRequest) => {
    setLoading(true);
    setErrorMessage('');
    try {
      const response = await login(payload);
      setAccessToken(response.access_token);
      onLoginSuccess(response);
    } catch (error: unknown) {
      const message = getErrorMessage(error);
      setErrorMessage(
        message === 'Network Error'
          ? 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối và thử lại.'
          : message,
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="login-page">
      {!showForm ? (
        <section className="login-welcome" aria-label="Chào mừng">
          <img
            className="login-welcome-logo"
            src="/images/case-manager-logo.png"
            alt="Biểu tượng CaseManager"
          />
          <Typography.Title className="login-welcome-title" level={1}>
            CaseManager
          </Typography.Title>
          <Button
            className="login-welcome-button"
            onClick={() => setShowForm(true)}
          >
            Đăng nhập
          </Button>
        </section>
      ) : (
        <Card className="login-card" variant="borderless">
          <div className="login-brand">
            <img
              className="login-logo"
              src="/images/case-manager-logo.png"
              alt=""
              aria-hidden="true"
            />
            <Typography.Title className="login-title" level={1}>
              CaseManager
            </Typography.Title>
          </div>

          <Form<LoginRequest>
            className="login-form"
            layout="vertical"
            requiredMark={false}
            onFinish={submit}
            onValuesChange={() => setErrorMessage('')}
          >
            {errorMessage && (
              <Alert
                className="login-error"
                type="error"
                showIcon
                message={errorMessage}
                role="alert"
              />
            )}

            <Form.Item
              name="username"
              rules={[
                { required: true, whitespace: true, message: 'Vui lòng nhập mã người dùng' },
              ]}
            >
              <Input
                className="login-input"
                autoComplete="username"
                aria-label="Mã người dùng"
                placeholder="Mã người dùng"
                prefix={<UserOutlined />}
              />
            </Form.Item>

            <Form.Item
              name="password"
              rules={[{ required: true, message: 'Vui lòng nhập mật khẩu' }]}
            >
              <Input.Password
                className="login-input"
                autoComplete="current-password"
                aria-label="Mật khẩu"
                placeholder="Mật khẩu"
                prefix={<LockOutlined />}
              />
            </Form.Item>

            <div className="login-submit-wrap">
              <Button
                className="login-submit"
                type="primary"
                htmlType="submit"
                loading={loading}
              >
                Đăng nhập
              </Button>
            </div>
          </Form>
        </Card>
      )}
    </main>
  );
}
