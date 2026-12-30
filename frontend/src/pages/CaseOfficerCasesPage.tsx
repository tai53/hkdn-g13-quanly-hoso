import { useEffect, useMemo, useState } from 'react';
import {
  CarOutlined,
  FileTextOutlined,
  SearchOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Pagination,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { TableColumnsType } from 'antd';
import dayjs from 'dayjs';
import { getCases } from '../api/cases.api';
import { getErrorMessage } from '../api/client';
import CaseDetailModal from '../components/CaseDetailModal';
import { STATUS_META } from '../constants/caseStatus';
import type { AuthUser } from '../types/auth';
import type { CaseStatus, CaseSummary } from '../types/cases';

type SidebarSection = 'cases' | 'subjects' | 'vehicles';

interface SidebarItem {
  key: SidebarSection;
  label: string;
  icon: JSX.Element;
}

const SIDEBAR_ITEMS: SidebarItem[] = [
  { key: 'cases', label: 'Quản lý hồ sơ', icon: <FileTextOutlined /> },
  { key: 'subjects', label: 'Đối tượng', icon: <TeamOutlined /> },
  { key: 'vehicles', label: 'Phương tiện', icon: <CarOutlined /> },
];

const FALLBACK_PAGE_LIMIT = 100;
const FALLBACK_MAX_PAGES = 5;

function isPendingUnassignedCase(item: CaseSummary, keyword: string): boolean {
  if (item.assignee_id !== null || item.status !== 'RECEIVED') {
    return false;
  }
  if (!keyword) {
    return true;
  }
  return item.code.toLocaleLowerCase('vi').includes(keyword.toLocaleLowerCase('vi'));
}

function getEmptyMessage(hasKeyword: boolean): string {
  return hasKeyword
    ? 'Không có hồ sơ phù hợp với mã hồ sơ đang tìm'
    : 'Chưa có hồ sơ chờ xử lý chưa có người nhận';
}

interface CaseOfficerCasesPageProps {
  user: AuthUser;
}

export default function CaseOfficerCasesPage({ user }: CaseOfficerCasesPageProps) {
  const [activeSection, setActiveSection] = useState<SidebarSection>('cases');

  // Dữ liệu danh sách & phân trang
  const [items, setItems] = useState<CaseSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Tìm kiếm theo mã hồ sơ
  const [keywordInput, setKeywordInput] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');

  // Modal xem chi tiết hồ sơ (dùng chung CaseDetailModal)
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const canClaimCase =
    user.role_code === 'CASE_OFFICER' && user.permissions.includes('CASE_UPDATE');

  // Debounce từ khóa tìm kiếm theo mã hồ sơ
  useEffect(() => {
    const trimmed = keywordInput.trim();
    const timer = window.setTimeout(() => {
      setDebouncedKeyword((prev) => {
        if (prev !== trimmed) {
          setPage(1);
        }
        return trimmed;
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [keywordInput]);

  // Chỉ tải các hồ sơ đang ở trạng thái chờ xử lý (RECEIVED) và chưa có người nhận
  useEffect(() => {
    if (activeSection !== 'cases') {
      return;
    }

    let cancelled = false;

    const loadCases = async () => {
      setLoading(true);
      setError('');

      try {
        const firstRes = await getCases({
          keyword: debouncedKeyword || undefined,
          status: 'RECEIVED',
          unassigned: 'true',
          page,
          limit,
        });
        if (cancelled) return;

        const allMatchScope = firstRes.items.every((item) =>
          isPendingUnassignedCase(item, debouncedKeyword),
        );

        // Nếu backend đã lọc đúng hồ sơ chưa có người nhận + tìm đúng theo mã hồ sơ, dùng phân trang server.
        // Ngược lại, thu thập và lọc an toàn phía client để loại bỏ hồ sơ đã có người phụ trách.
        const needsClientScopeFallback =
          !allMatchScope || firstRes.total > firstRes.items.length;

        if (!needsClientScopeFallback) {
          setItems(firstRes.items);
          setTotal(firstRes.total);
          return;
        }

        const collected: CaseSummary[] = [];
        let nextPage = 1;
        let expectedTotal = Infinity;

        while (collected.length < expectedTotal && nextPage <= FALLBACK_MAX_PAGES) {
          const res = await getCases({
            keyword: debouncedKeyword || undefined,
            status: 'RECEIVED',
            page: nextPage,
            limit: FALLBACK_PAGE_LIMIT,
          });
          if (cancelled) return;

          expectedTotal = res.total;
          collected.push(...res.items);
          if (res.items.length < FALLBACK_PAGE_LIMIT) {
            break;
          }
          nextPage += 1;
        }

        const scoped = collected.filter((item) =>
          isPendingUnassignedCase(item, debouncedKeyword),
        );
        const start = (page - 1) * limit;
        setItems(scoped.slice(start, start + limit));
        setTotal(scoped.length);
      } catch (err) {
        if (!cancelled) {
          setItems([]);
          setTotal(0);
          setError(getErrorMessage(err));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadCases();
    return () => {
      cancelled = true;
    };
  }, [activeSection, debouncedKeyword, page, limit, refreshTick]);

  const handleResetFilters = () => {
    setKeywordInput('');
    setDebouncedKeyword('');
    setPage(1);
  };

  const handleOpenDetail = (caseId: string) => {
    setSelectedCaseId(caseId);
    setDetailOpen(true);
  };

  const hasKeyword = Boolean(debouncedKeyword);

  const columns: TableColumnsType<CaseSummary> = useMemo(
    () => [
      {
        title: 'Hồ sơ',
        dataIndex: 'code',
        key: 'code',
        width: 140,
        align: 'center',
        render: (value: string) => <span className="case-code-cell">{value}</span>,
      },
      {
        title: 'Tiêu đề',
        dataIndex: 'title',
        key: 'title',
        ellipsis: true,
      },
      {
        title: 'Ngày tạo',
        dataIndex: 'created_at',
        key: 'created_at',
        width: 150,
        align: 'center',
        render: (value: string) => dayjs(value).format('DD/MM/YYYY'),
      },
      {
        title: 'Trạng thái',
        dataIndex: 'status',
        key: 'status',
        width: 185,
        align: 'center',
        render: (status: CaseStatus) => {
          const meta = STATUS_META[status] ?? {
            label: status,
            badgeClass: 'case-status-pill case-status-received',
          };
          return <Tag className={meta.badgeClass}>{meta.label}</Tag>;
        },
      },
      {
        title: 'Thao tác',
        key: 'actions',
        width: 130,
        align: 'center',
        render: (_: unknown, record: CaseSummary) => (
          <Button
            type="link"
            className="case-action-link"
            onClick={(event) => {
              event.stopPropagation();
              handleOpenDetail(record.id);
            }}
          >
            Xem hồ sơ
          </Button>
        ),
      },
    ],
    [],
  );

  const startItem = total === 0 ? 0 : (page - 1) * limit + 1;
  const endItem = Math.min(page * limit, total);

  const renderPlaceholderModule = (
    pageTitle: string,
    cardTitle: string,
    todoMessage: string,
    emptyLabel: string,
    tableHeaders: string[],
  ) => (
    <>
      <Typography.Title level={3} className="cbxl-page-title">
        {pageTitle}
      </Typography.Title>
      <Card variant="borderless" className="cases-section-card">
        <div className="cases-section-header">
          <Typography.Title level={5} className="cases-section-title">
            {cardTitle}
          </Typography.Title>
        </div>
        <div className="cases-section-body">
          {/* TODO: Tích hợp API backend cho phân hệ này khi backend cung cấp endpoint. */}
          <Alert
            type="info"
            showIcon
            className="cbxl-todo-alert"
            message={todoMessage}
          />
          <Table
            rowKey="id"
            className="cases-table"
            columns={tableHeaders.map((title, idx) => ({
              title,
              dataIndex: `col_${idx}`,
              key: `col_${idx}`,
            }))}
            dataSource={[]}
            pagination={false}
            locale={{
              emptyText: (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={emptyLabel}
                />
              ),
            }}
          />
        </div>
      </Card>
    </>
  );

  return (
    <div className="cbxl-workspace">
      <aside className="cbxl-sidebar" aria-label="Điều hướng Cán bộ xử lý">
        <nav className="cbxl-sidebar-nav">
          {SIDEBAR_ITEMS.map((item) => {
            const isActive = activeSection === item.key;
            return (
              <button
                key={item.key}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                className={`cbxl-sidebar-item${isActive ? ' is-active' : ''}`}
                onClick={() => setActiveSection(item.key)}
              >
                <span className="cbxl-sidebar-icon">{item.icon}</span>
                <span className="cbxl-sidebar-label">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      <section className="cbxl-main">
        {activeSection === 'cases' && (
          <>
            <Typography.Title level={3} className="cbxl-page-title">
              Quản lý hồ sơ vụ việc
            </Typography.Title>

            <Card variant="borderless" className="cases-section-card">
              <div className="cases-section-header">
                <Typography.Title level={5} className="cases-section-title">
                  Danh sách hồ sơ
                </Typography.Title>
              </div>

              <div className="cases-section-body">
                <div className="cbxl-filter-bar">
                  <Input
                    allowClear
                    aria-label="Tìm theo mã hồ sơ"
                    className="cbxl-filter-keyword"
                    prefix={<SearchOutlined />}
                    placeholder="Nhập mã hồ sơ"
                    value={keywordInput}
                    onChange={(event) => setKeywordInput(event.target.value)}
                    onPressEnter={() => {
                      const trimmed = keywordInput.trim();
                      setDebouncedKeyword(trimmed);
                      setPage(1);
                    }}
                  />

                  <Button className="cases-reset-btn" onClick={handleResetFilters}>
                    Đặt lại
                  </Button>
                </div>

                {error && (
                  <Alert
                    type="error"
                    showIcon
                    className="cases-error-alert"
                    message="Không tải được danh sách hồ sơ"
                    description={error}
                  />
                )}

                <Table<CaseSummary>
                  rowKey="id"
                  className="cases-table"
                  rowClassName="cases-table-row"
                  columns={columns}
                  dataSource={items}
                  loading={loading}
                  pagination={false}
                  scroll={{ x: 760 }}
                  onRow={(record) => ({
                    onClick: () => handleOpenDetail(record.id),
                  })}
                  locale={{
                    emptyText: (
                      <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description={getEmptyMessage(hasKeyword)}
                      />
                    ),
                  }}
                />

                <div className="cases-pagination-bar">
                  <Typography.Text className="cases-pagination-summary">
                    {total === 0
                      ? 'Hiển thị 0 trong tổng số 0 hồ sơ'
                      : `Hiển thị ${startItem} - ${endItem} trong tổng số ${total} hồ sơ`}
                  </Typography.Text>
                  <Pagination
                    current={page}
                    pageSize={limit}
                    total={total}
                    showSizeChanger={false}
                    onChange={(nextPage) => setPage(nextPage)}
                  />
                </div>
              </div>
            </Card>
          </>
        )}

        {activeSection === 'subjects' &&
          renderPlaceholderModule(
            'Quản lý đối tượng',
            'Danh sách đối tượng',
            'TODO: Chưa có API quản lý đối tượng từ backend. Giao diện sẵn sàng tích hợp khi API được cung cấp.',
            'Chưa có dữ liệu đối tượng (chờ tích hợp API)',
            ['Họ và tên', 'CCCD / Định danh', 'Vai trò liên quan', 'Hồ sơ liên kết', 'Thao tác'],
          )}

        {activeSection === 'vehicles' &&
          renderPlaceholderModule(
            'Quản lý phương tiện',
            'Danh sách phương tiện',
            'TODO: Chưa có API quản lý phương tiện từ backend. Giao diện sẵn sàng tích hợp khi API được cung cấp.',
            'Chưa có dữ liệu phương tiện (chờ tích hợp API)',
            ['Biển kiểm soát', 'Loại phương tiện', 'Chủ sở hữu', 'Hồ sơ liên kết', 'Thao tác'],
          )}
      </section>

      <CaseDetailModal
        caseId={selectedCaseId}
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        canClaim={canClaimCase}
        onClaimSuccess={() => setRefreshTick((tick) => tick + 1)}
      />
    </div>
  );
}
