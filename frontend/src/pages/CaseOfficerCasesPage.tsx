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
  Select,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { TableColumnsType } from 'antd';
import dayjs from 'dayjs';
import { getCases } from '../api/cases.api';
import { getErrorMessage } from '../api/client';
import CaseDetailModal from '../components/CaseDetailModal';
import CaseOfficerDetailView from '../components/CaseOfficerDetailView';
import { STATUS_META } from '../constants/caseStatus';
import type { AuthUser } from '../types/auth';
import type { CaseSearchParams, CaseStatus, CaseSummary } from '../types/cases';

type SidebarSection = 'cases' | 'subjects' | 'vehicles';
type AssigneeGroup = 'UNASSIGNED' | 'ASSIGNED_TO_ME';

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

const ASSIGNEE_FILTER_OPTIONS: { value: AssigneeGroup; label: string }[] = [
  { value: 'UNASSIGNED', label: 'Hồ sơ chưa có người phụ trách' },
  { value: 'ASSIGNED_TO_ME', label: 'Hồ sơ đã được giao cho mình' },
];

const FALLBACK_PAGE_LIMIT = 100;
const FALLBACK_MAX_PAGES = 5;

function matchesCaseOfficerScope(
  item: CaseSummary,
  userId: string,
  assigneeGroup?: AssigneeGroup,
  keyword = '',
): boolean {
  if (keyword && !item.code.toLocaleLowerCase('vi').includes(keyword.toLocaleLowerCase('vi'))) {
    return false;
  }
  if (assigneeGroup === 'UNASSIGNED') {
    return item.assignee_id === null && item.status === 'RECEIVED';
  }
  if (assigneeGroup === 'ASSIGNED_TO_ME') {
    return item.assignee_id === userId;
  }
  return (item.assignee_id === null && item.status === 'RECEIVED') || item.assignee_id === userId;
}

function getEmptyMessage(hasFilters: boolean): string {
  return hasFilters
    ? 'Không có hồ sơ phù hợp với điều kiện tìm kiếm'
    : 'Chưa có hồ sơ nào trong phạm vi xử lý';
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

  // Tìm kiếm theo mã hồ sơ & lọc theo nhóm người phụ trách (không dùng bộ lọc trạng thái)
  const [keywordInput, setKeywordInput] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [assigneeGroup, setAssigneeGroup] = useState<AssigneeGroup | undefined>(undefined);

  // Modal xem nhanh + nhận hồ sơ cho hồ sơ chờ xử lý chưa có người nhận
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  // Trang chi tiết 4 tab (Figma) cho hồ sơ đang xử lý / đã giao cho mình
  const [detailPageCaseId, setDetailPageCaseId] = useState<string | null>(null);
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

  // Tải danh sách hồ sơ theo phạm vi quyền CASE_OFFICER (chưa nhận ở trạng thái chờ xử lý + đã giao cho mình)
  useEffect(() => {
    if (activeSection !== 'cases' || detailPageCaseId !== null) {
      return;
    }

    let cancelled = false;

    const loadCases = async () => {
      setLoading(true);
      setError('');

      try {
        const baseParams: CaseSearchParams = {
          keyword: debouncedKeyword || undefined,
        };

        if (assigneeGroup === 'UNASSIGNED') {
          baseParams.status = 'RECEIVED';
          baseParams.unassigned = 'true';
        } else if (assigneeGroup === 'ASSIGNED_TO_ME') {
          baseParams.assignee_id = user.id;
        }

        const firstRes = await getCases({
          ...baseParams,
          page,
          limit,
        });
        if (cancelled) return;

        const allMatchScope = firstRes.items.every((item) =>
          matchesCaseOfficerScope(item, user.id, assigneeGroup, debouncedKeyword),
        );

        const needsClientScopeFallback =
          !allMatchScope ||
          (assigneeGroup !== 'ASSIGNED_TO_ME' && firstRes.total > firstRes.items.length);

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
            status: assigneeGroup === 'UNASSIGNED' ? 'RECEIVED' : undefined,
            assignee_id: assigneeGroup === 'ASSIGNED_TO_ME' ? user.id : undefined,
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
          matchesCaseOfficerScope(item, user.id, assigneeGroup, debouncedKeyword),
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
  }, [activeSection, detailPageCaseId, debouncedKeyword, assigneeGroup, page, limit, user.id, refreshTick]);

  const handleResetFilters = () => {
    setKeywordInput('');
    setDebouncedKeyword('');
    setAssigneeGroup(undefined);
    setPage(1);
  };

  const handleOpenDetail = (record: CaseSummary) => {
    // Hồ sơ đang chờ xử lý và chưa có người nhận -> mở modal cũ kèm nút Nhận hồ sơ
    if (record.assignee_id === null && record.status === 'RECEIVED') {
      setSelectedCaseId(record.id);
      setDetailOpen(true);
      return;
    }
    // Hồ sơ đã giao cho mình / đang xử lý -> mở giao diện chi tiết 4 tab theo thiết kế Figma
    setDetailPageCaseId(record.id);
  };

  // Nhận hồ sơ thành công -> đóng modal xem nhanh và mở thẳng trang chi tiết 4 tab (G13-099)
  const handleClaimSuccess = () => {
    setDetailOpen(false);
    setDetailPageCaseId(selectedCaseId);
    setSelectedCaseId(null);
  };

  // Hồ sơ có thể vừa được người khác nhận (409) -> tải lại danh sách khi đóng modal
  const handleCloseModal = () => {
    setDetailOpen(false);
    setRefreshTick((tick) => tick + 1);
  };

  const hasFilters = Boolean(debouncedKeyword || assigneeGroup);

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
              handleOpenDetail(record);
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
                onClick={() => {
                  setActiveSection(item.key);
                  setDetailPageCaseId(null);
                }}
              >
                <span className="cbxl-sidebar-icon">{item.icon}</span>
                <span className="cbxl-sidebar-label">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      <section className="cbxl-main">
        {activeSection === 'cases' && detailPageCaseId && (
          <CaseOfficerDetailView
            caseId={detailPageCaseId}
            user={user}
            onBack={() => setDetailPageCaseId(null)}
            onCaseUpdated={() => setRefreshTick((tick) => tick + 1)}
          />
        )}

        {activeSection === 'cases' && !detailPageCaseId && (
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

                  <Select
                    allowClear
                    aria-label="Bộ lọc người phụ trách"
                    className="cbxl-filter-assignee"
                    placeholder="Bộ lọc người phụ trách"
                    options={ASSIGNEE_FILTER_OPTIONS}
                    value={assigneeGroup}
                    onChange={(value) => {
                      setAssigneeGroup(value);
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
                    onClick: () => handleOpenDetail(record),
                  })}
                  locale={{
                    emptyText: (
                      <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description={getEmptyMessage(hasFilters)}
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

      {/* key: tạo modal mới cho mỗi hồ sơ để không chớp nội dung của hồ sơ vừa nhận */}
      <CaseDetailModal
        key={selectedCaseId ?? 'none'}
        caseId={selectedCaseId}
        open={detailOpen}
        onClose={handleCloseModal}
        canClaim={canClaimCase}
        onClaimSuccess={handleClaimSuccess}
      />
    </div>
  );
}
