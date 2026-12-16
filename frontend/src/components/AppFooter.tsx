import { Layout } from 'antd';

const { Footer } = Layout;

export default function AppFooter() {
  return (
    <Footer className="cm-footer">
      <div className="cm-footer-inner">
        @2026 - Hệ thống quản lý vụ việc và hồ sơ nghiệp vụ - CaseManager | Phiên bản v1.0
      </div>
    </Footer>
  );
}
