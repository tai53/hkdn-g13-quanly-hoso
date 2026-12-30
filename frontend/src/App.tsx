import { useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { LogoutOutlined } from '@ant-design/icons';
import { App as AntApp, Button, Card, Descriptions, Layout, Spin, Typography } from 'antd';
import { getMe, logout } from './api/auth.api';
import { clearAccessToken, getAccessToken, getErrorMessage, setUnauthorizedHandler } from './api/client';
import AppFooter from './components/AppFooter';
import AppHeader from './components/AppHeader';
import CaseOfficerCasesPage from './pages/CaseOfficerCasesPage';
import CasesPage from './pages/CasesPage';
import LoginPage from './pages/LoginPage';
import type { AuthUser, LoginResponse } from './types/auth';

const { Content } = Layout;

export default function App() {
  const { message } = AntApp.useApp();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const sessionInvalidated = useRef(false);

  useEffect(() => {
    let active = true;
    setUnauthorizedHandler(() => {
      clearAccessToken();
      setUser(null);
      setIsAuthenticated(false);
      setCheckingSession(false);
      if (!sessionInvalidated.current) {
        sessionInvalidated.current = true;
        message.warning('Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.');
      }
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
    sessionInvalidated.current = false;
    setUser(response.user);
    setIsAuthenticated(true);
  };

  const handleLogout = async () => {
    try {
      await logout();
      message.success('Đăng xuất thành công.');
    } catch (error: unknown) {
      if (!(isAxiosError(error) && error.response?.status === 401)) {
        message.error(getErrorMessage(error));
      }
    } finally {
      clearAccessToken();
      setUser(null);
      setIsAuthenticated(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="session-loading">
        <Spin tip="Đang kiểm tra phiên đăng nhập...">
          <div className="session-loading-box" />
        </Spin>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  const isIntakeOfficerHome =
    user.role_code === 'INTAKE_OFFICER' && user.permissions.includes('CASE_VIEW');
  const isCaseOfficerHome =
    user.role_code === 'CASE_OFFICER' && user.permissions.includes('CASE_VIEW');

  return (
    <Layout className="app-layout">
      <AppHeader user={user} onLogout={() => void handleLogout()} />
      <Content className={isCaseOfficerHome ? 'app-workspace-shell' : 'app-content'}>
        {isIntakeOfficerHome ? (
          <CasesPage user={user} />
        ) : isCaseOfficerHome ? (
          <CaseOfficerCasesPage user={user} />
        ) : (
          <Card
            title="Thông tin tài khoản"
            extra={
              <Button icon={<LogoutOutlined />} onClick={() => void handleLogout()}>
                Đăng xuất
              </Button>
            }
          >
            <Typography.Paragraph type="secondary">
              Trang chủ danh sách hồ sơ hiện hỗ trợ tài khoản Cán bộ tiếp nhận
              (INTAKE_OFFICER) và Cán bộ xử lý (CASE_OFFICER) có quyền xem hồ sơ.
            </Typography.Paragraph>
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label="Tên đăng nhập">{user.username}</Descriptions.Item>
              <Descriptions.Item label="Họ và tên">{user.full_name}</Descriptions.Item>
              <Descriptions.Item label="Vai trò">{user.role_code}</Descriptions.Item>
            </Descriptions>
          </Card>
        )}
      </Content>
      <AppFooter />
    </Layout>
  );
}
