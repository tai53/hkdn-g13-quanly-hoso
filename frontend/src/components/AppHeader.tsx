import { BellOutlined, LogoutOutlined, SettingOutlined, UserOutlined } from '@ant-design/icons';
import { Button, Dropdown, Layout, Popover, Space, Tag, Typography } from 'antd';
import type { MenuProps } from 'antd';
import type { AuthUser } from '../types/auth';
import HealthStatus from './HealthStatus';

const { Header } = Layout;

interface AppHeaderProps {
  user: AuthUser;
  onLogout: () => void;
}

export default function AppHeader({ user, onLogout }: AppHeaderProps) {
  const userMenuItems: MenuProps['items'] = [
    {
      key: 'profile',
      disabled: true,
      label: (
        <div className="cm-user-menu-info">
          <Typography.Text strong>{user.full_name}</Typography.Text>
          <Typography.Text type="secondary" className="cm-user-menu-meta">
            @{user.username} · {user.role_code}
          </Typography.Text>
        </div>
      ),
    },
    { type: 'divider' },
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      danger: true,
      label: 'Đăng xuất',
      onClick: onLogout,
    },
  ];

  const notificationContent = (
    <div className="cm-header-popover">
      <Typography.Text strong>Thông tin phiên làm việc</Typography.Text>
      <Typography.Paragraph className="cm-header-popover-text">
        Đang đăng nhập với tài khoản <Typography.Text strong>{user.full_name}</Typography.Text> ({user.role_code}).
      </Typography.Paragraph>
      <div className="cm-header-permissions">
        {user.permissions.map((perm) => (
          <Tag key={perm}>{perm}</Tag>
        ))}
      </div>
    </div>
  );

  const settingsContent = (
    <div className="cm-header-popover">
      <Typography.Text strong>Trạng thái hệ thống</Typography.Text>
      <div className="cm-header-health-row">
        <HealthStatus />
      </div>
    </div>
  );

  return (
    <Header className="cm-header">
      <div className="cm-header-inner">
        <div className="cm-brand">
          <img
            className="cm-brand-logo"
            src="/images/logo.png"
            alt="Logo CaseManager"
          />
          <span className="cm-brand-text">
            <span className="cm-brand-text-primary">Case</span>
            <span className="cm-brand-text-secondary">Manager</span>
          </span>
        </div>

        <Space size={20} align="center">
          <Popover content={notificationContent} trigger="click" placement="bottomRight">
            <Button
              type="text"
              shape="circle"
              icon={<BellOutlined className="cm-header-icon" />}
              aria-label="Thông báo phiên làm việc"
            />
          </Popover>

          <Popover content={settingsContent} trigger="click" placement="bottomRight">
            <Button
              type="text"
              shape="circle"
              icon={<SettingOutlined className="cm-header-icon" />}
              aria-label="Trạng thái kết nối hệ thống"
            />
          </Popover>

          <Dropdown menu={{ items: userMenuItems }} trigger={['click']} placement="bottomRight">
            <Button
              type="text"
              shape="circle"
              className="cm-user-trigger"
              title={user.full_name}
              aria-label="Tài khoản người dùng"
            >
              <UserOutlined className="cm-header-icon" />
            </Button>
          </Dropdown>
        </Space>
      </div>
    </Header>
  );
}
