import { useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import { App as AntApp, Button, Card, Descriptions, Spin } from 'antd';
import { LogoutOutlined } from '@ant-design/icons';
import { getMe, logout } from './api/auth.api';
import { clearAccessToken, getAccessToken, getErrorMessage, setUnauthorizedHandler } from './api/client';
import LoginPage from './pages/LoginPage';
import type { AuthUser, LoginResponse } from './types/auth';

export default function App() {
  const { message } = AntApp.useApp();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let active = true;
    setUnauthorizedHandler(() => {
      clearAccessToken();
      setUser(null);
      setIsAuthenticated(false);
      setCheckingSession(false);
    });

    if (!getAccessToken()) {
      setCheckingSession(false);
      return () => {
        active = false;
        setUnauthorizedHandler(null);
      };
    }

    getMe()
      .then((currentUser) => {
        if (active) {
          setUser(currentUser);
          setIsAuthenticated(true);
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setUser(null);
        setIsAuthenticated(false);
        if (!(isAxiosError(error) && error.response?.status === 401)) {
          message.error(getErrorMessage(error));
        }
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });

    return () => {
      active = false;
      setUnauthorizedHandler(null);
    };
  }, [message]);

  const handleLoginSuccess = (response: LoginResponse) => {
    setUser(response.user);
    setIsAuthenticated(true);
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch (error: unknown) {
      message.error(getErrorMessage(error));
    } finally {
      clearAccessToken();
      setUser(null);
      setIsAuthenticated(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="session-loading">
        <Spin tip="Đang kiểm tra phiên đăng nhập..." />
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <main className="auth-success-page">
      <Card
        className="auth-success-card"
        title="Đăng nhập thành công"
        extra={
          <Button icon={<LogoutOutlined />} onClick={handleLogout}>
            Đăng xuất
          </Button>
        }
      >
        <Descriptions column={1}>
          <Descriptions.Item label="Tên đăng nhập">{user.username}</Descriptions.Item>
          <Descriptions.Item label="Họ và tên">{user.full_name}</Descriptions.Item>
          <Descriptions.Item label="Vai trò">{user.role_code}</Descriptions.Item>
        </Descriptions>
      </Card>
    </main>
  );
}
