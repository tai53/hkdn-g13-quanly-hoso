import { useEffect, useState } from 'react';
import { CarOutlined, FileTextOutlined, SearchOutlined, TeamOutlined } from '@ant-design/icons';
import { Alert, App as AntApp, Button, Card, Empty, Input, Pagination, Select, Table, Tag, Typography } from 'antd';
import type { TableColumnsType } from 'antd';
import dayjs from 'dayjs';
import CaseDetailModal from '../components/CaseDetailModal';
import { STATUS_META } from '../constants/caseStatus';
import {
  claimUnassignedCaseMock,
  getCaseDetailMock,
  listCasesByGroupMock,
  MockCaseError,
} from '../services/caseOfficerCases.mock';
import type { CaseGroup } from '../services/caseOfficerCases.mock';
import type { AuthUser } from '../types/auth';
import type { CaseDetail, CaseStatus, CaseSummary } from '../types/cases';

const PAGE_SIZE = 6;
const GROUP_OPTIONS: Array<{ value: CaseGroup; label: string }> = [
  { value: 'UNASSIGNED', label: 'Hồ sơ chưa có người phụ trách' },
  { value: 'ASSIGNED_TO_ME', label: 'Hồ sơ mình đang phụ trách' },
];

type WorkspaceSection = 'CASES' | 'VEHICLES' | 'SUBJECTS';

interface CaseOfficerCasesPageProps {
  user: AuthUser;
}

export default function CaseOfficerCasesPage({ user }: CaseOfficerCasesPageProps) {
  const { message } = AntApp.useApp();
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('CASES');
  const [group, setGroup] = useState<CaseGroup>('UNASSIGNED');
  const [items, setItems] = useState<CaseSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [claimLoading, setClaimLoading] = useState(false);

  useEffect(() => {
    if (activeSection !== 'CASES') return;
    let active = true;
    setLoading(true);
    setError('');
    listCasesByGroupMock({ keyword, group, page, limit: PAGE_SIZE })
      .then((result) => {
        if (!active) return;
        setItems(result.items);
        setTotal(result.total);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Không tải được danh sách hồ sơ.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeSection, keyword, group, page, refreshVersion]);

  const resetFilters = () => {
    setKeyword('');
    setGroup('UNASSIGNED');
    setPage(1);
  };

  const openDetail = (record: CaseSummary) => {
    setSelectedCaseId(record.id);
    setDetailOpen(true);
  };

  const closeDetail = () => {
    setDetailOpen(false);
    setSelectedCaseId(null);
  };

  const handleClaim = async (detail: CaseDetail) => {
    if (group !== 'UNASSIGNED' || detail.assignee_id !== null || detail.status !== 'RECEIVED') {
      message.warning('Chỉ có thể nhận hồ sơ chưa phân công đang chờ tiếp nhận xử lý.');
      return;
    }

    setClaimLoading(true);
    try {
      const claimed = await claimUnassignedCaseMock(detail.id);
      message.success(`Đã nhận hồ sơ ${claimed.code} thành công.`);
      closeDetail();
      setRefreshVersion((version) => version + 1);
    } catch (reason: unknown) {
      if (reason instanceof MockCaseError && reason.status === 409) {
        message.warning('Hồ sơ đã được người khác nhận. Danh sách hồ sơ đã được cập nhật.');
        closeDetail();
        setRefreshVersion((version) => version + 1);
      } else {
        message.error(reason instanceof Error ? reason.message : 'Không thể nhận hồ sơ. Vui lòng thử lại.');
      }
    } finally {
      setClaimLoading(false);
    }
  };

  const columns: TableColumnsType<CaseSummary> = [
    {
      title: 'Hồ sơ',
      dataIndex: 'code',
      width: 170,
      render: (code: string) => <span className="case-code-cell">{code}</span>,
    },
    { title: 'Tiêu đề', dataIndex: 'title', ellipsis: true },
    {
      title: 'Ngày tạo',
      dataIndex: 'created_at',
      width: 150,
      align: 'center',
      render: (value: string) => dayjs(value).format('DD/MM/YYYY'),
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      width: 210,
      align: 'center',
      render: (value: CaseStatus) => <Tag className={STATUS_META[value].badgeClass}>{STATUS_META[value].label}</Tag>,
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 150,
      align: 'center',
      render: (_value: unknown, record: CaseSummary) => (
        <Button type="link" className="unassigned-view-button" onClick={() => openDetail(record)}>
          Xem hồ sơ
        </Button>
      ),
    },
  ];

  const firstItem = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastItem = Math.min(page * PAGE_SIZE, total);

  return (
    <div className="case-officer-workspace">
      <nav className="case-officer-taskbar" aria-label="Điều hướng nghiệp vụ">
        <button
          type="button"
          className={`case-officer-taskbar-item${activeSection === 'CASES' ? ' is-active' : ''}`}
          aria-current={activeSection === 'CASES' ? 'page' : undefined}
          onClick={() => setActiveSection('CASES')}
        >
          <FileTextOutlined /> Hồ sơ
        </button>
        <button
          type="button"
          className={`case-officer-taskbar-item${activeSection === 'VEHICLES' ? ' is-active' : ''}`}
          aria-current={activeSection === 'VEHICLES' ? 'page' : undefined}
          onClick={() => setActiveSection('VEHICLES')}
        >
          <CarOutlined /> Phương tiện
        </button>
        <button
          type="button"
          className={`case-officer-taskbar-item${activeSection === 'SUBJECTS' ? ' is-active' : ''}`}
          aria-current={activeSection === 'SUBJECTS' ? 'page' : undefined}
          onClick={() => setActiveSection('SUBJECTS')}
        >
          <TeamOutlined /> Đối tượng
        </button>
      </nav>

      <main className="case-officer-workspace-content">
        {activeSection === 'CASES' ? (
          <>
            <Typography.Title level={2} className="unassigned-page-title">
              Quản lý hồ sơ vụ việc
            </Typography.Title>

            <Card className="unassigned-cases-card" variant="borderless">
              <div className="unassigned-card-header">Danh sách hồ sơ</div>
              <div className="unassigned-card-body">
                <div className="unassigned-filters">
                  <Input
                    allowClear
                    aria-label="Tìm theo mã hồ sơ"
                    className="unassigned-code-filter"
                    prefix={<SearchOutlined />}
                    placeholder="Nhập mã hồ sơ"
                    value={keyword}
                    onChange={(event) => {
                      setKeyword(event.target.value);
                      setPage(1);
                    }}
                  />
                  <Select
                    aria-label="Lọc theo nhóm hồ sơ"
                    className="unassigned-group-filter"
                    options={GROUP_OPTIONS}
                    value={group}
                    onChange={(value: CaseGroup) => {
                      setGroup(value);
                      setPage(1);
                    }}
                  />
                  <Button className="unassigned-reset-button" onClick={resetFilters}>
                    Đặt lại
                  </Button>
                </div>

                {error && <Alert className="cases-error-alert" type="error" showIcon message={error} />}

                <Table<CaseSummary>
                  className="cases-table unassigned-cases-table"
                  rowKey="id"
                  columns={columns}
                  dataSource={items}
                  loading={loading}
                  pagination={false}
                  locale={{
                    emptyText: (
                      <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description={group === 'UNASSIGNED' ? 'Không có hồ sơ chưa nhận' : 'Bạn chưa phụ trách hồ sơ nào'}
                      />
                    ),
                  }}
                  scroll={{ x: 760 }}
                />

                <div className="unassigned-pagination-bar">
                  <Typography.Text className="unassigned-pagination-summary">
                    Hiển thị {firstItem} - {lastItem} trong tổng số {total} hồ sơ
                  </Typography.Text>
                  <Pagination
                    current={page}
                    pageSize={PAGE_SIZE}
                    total={total}
                    showSizeChanger={false}
                    showQuickJumper
                    onChange={setPage}
                  />
                </div>
              </div>
            </Card>
          </>
        ) : (
          <Alert
            showIcon
            type="info"
            message={activeSection === 'VEHICLES' ? 'Phương tiện' : 'Đối tượng'}
            description="Chức năng đang được phát triển."
          />
        )}
      </main>

      <CaseDetailModal
        caseId={selectedCaseId}
        open={detailOpen}
        onClose={closeDetail}
        detailLoader={getCaseDetailMock}
        showClaimButton={
          activeSection === 'CASES' && group === 'UNASSIGNED' && user.role_code === 'CASE_OFFICER'
        }
        hideActivities
        claimLoading={claimLoading}
        onClaim={handleClaim}
      />
    </div>
  );
}
