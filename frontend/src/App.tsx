import type { CSSProperties } from 'react';
import { Layout, Typography } from 'antd';
import HealthStatus from './components/HealthStatus';
import CasesPage from './pages/CasesPage';
import { colors } from './theme';

const { Header, Content } = Layout;

const styles: Record<string, CSSProperties> = {
  header: {
    background: colors.bgContainer,
    borderBottom: `1px solid ${colors.borderSplit}`,
  },
};

export default function App() {
  return (
    <Layout className="app-layout">
      <Header className="app-header" style={styles.header}>
        <Typography.Title level={4} className="app-title">
          Hệ thống quản lý vụ việc và hồ sơ nghiệp vụ
        </Typography.Title>
        <HealthStatus />
      </Header>
      <Content className="app-content">
        <CasesPage />
      </Content>
    </Layout>
  );
}
