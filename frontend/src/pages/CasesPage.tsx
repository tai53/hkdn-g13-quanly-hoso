import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  FileTextOutlined,
  PlusOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  Alert,
  App as AntApp,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Empty,
  Form,
  Input,
  Modal,
  Pagination,
  Select,
  Spin,
  Table,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import type { TableColumnsType } from 'antd';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { createCase, getCaseById, getCases } from '../api/cases.api';
import { getErrorMessage } from '../api/client';
import { getUsersList } from '../api/users.api';
import type { AuthUser } from '../types/auth';
import type {
  CaseDetail,
  CaseSearchParams,
  CaseStatus,
  CaseSummary,
  CreateCaseInput,
} from '../types/cases';

const { RangePicker } = DatePicker;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATUS_META: Record<CaseStatus, { label: string; badgeClass: string }> = {
  RECEIVED: { label: 'Chờ tiếp nhận xử lý', badgeClass: 'case-status-pill case-status-received' },
  IN_PROGRESS: { label: 'Đang xử lý', badgeClass: 'case-status-pill case-status-progress' },
  COMPLETED: { label: 'Đã hoàn tất', badgeClass: 'case-status-pill case-status-completed' },
};

const STATUS_OPTIONS: Array<{ value: CaseStatus; label: string }> = [
  { value: 'RECEIVED', label: 'Chờ tiếp nhận xử lý' },
  { value: 'IN_PROGRESS', label: 'Đang xử lý' },
  { value: 'COMPLETED', label: 'Đã hoàn tất' },
];

type DateRangeValue = [Dayjs | null, Dayjs | null] | null;

interface CaseStats {
  total: number;
  pending: number;
  completed: number;
}

interface CasesPageProps {
  user?: AuthUser | null;
}

interface CreateCaseFormValues {
  title: string;
  occurred_at?: Dayjs;
  location?: string;
  summary?: string;
  assignee_id?: string;
}

export default function CasesPage({ user }: CasesPageProps) {
  const { message } = AntApp.useApp();

  // Dữ liệu danh sách & phân trang
  const [items, setItems] = useState<CaseSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Thống kê tổng quan (3 thẻ phía trên)
  const [stats, setStats] = useState<CaseStats>({ total: 0, pending: 0, completed: 0 });
  const [statsLoading, setStatsLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  // Bộ lọc theo API GET /api/cases
  const [keywordInput, setKeywordInput] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<CaseStatus | undefined>(undefined);
  const [assigneeFilter, setAssigneeFilter] = useState<string | undefined>(undefined);
  const [assigneeSearch, setAssigneeSearch] = useState('');
  const [dateRange, setDateRange] = useState<DateRangeValue>(null);

  // Danh sách người phụ trách thu thập từ các hồ sơ đã tải (+ GET /users nếu có quyền)
  const [knownAssignees, setKnownAssignees] = useState<Record<string, string>>({});

  // Modal tạo hồ sơ mới
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm] = Form.useForm<CreateCaseFormValues>();

  // Modal xem chi tiết hồ sơ
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [selectedCase, setSelectedCase] = useState<CaseDetail | null>(null);

  const canCreateCase = !user || user.permissions.includes('CASE_CREATE');
  const canListUsers = Boolean(user?.permissions.includes('USER_ROLE_MANAGE'));

  // Debounce từ khóa tìm kiếm để giảm số lần gọi API khi gõ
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

  // Thêm người dùng hiện tại và danh sách user (nếu có quyền USER_ROLE_MANAGE) vào danh sách chọn
  useEffect(() => {
    if (user) {
      setKnownAssignees((prev) => (prev[user.id] ? prev : { ...prev, [user.id]: user.full_name }));
    }
    if (!canListUsers) return;

    let active = true;
    getUsersList(100)
      .then((res) => {
        if (!active) return;
        setKnownAssignees((prev) => {
          const next = { ...prev };
          for (const u of res.items) {
            if (u.is_active) {
              next[u.id] = u.full_name;
            }
          }
          return next;
        });
      })
      .catch(() => {
        // Không làm gián đoạn màn hình hồ sơ nếu không lấy được danh sách user
      });

    return () => {
      active = false;
    };
  }, [user, canListUsers]);

  // Tải số liệu 3 thẻ thống kê từ API hiện có
  useEffect(() => {
    let active = true;
    setStatsLoading(true);

    Promise.all([
      getCases({ page: 1, limit: 1 }),
      getCases({ status: 'RECEIVED', page: 1, limit: 1 }),
      getCases({ status: 'IN_PROGRESS', page: 1, limit: 1 }),
      getCases({ status: 'COMPLETED', page: 1, limit: 1 }),
    ])
      .then(([allRes, receivedRes, progressRes, completedRes]) => {
        if (!active) return;
        setStats({
          total: allRes.total,
          pending: receivedRes.total + progressRes.total,
          completed: completedRes.total,
        });
      })
      .catch(() => {
        // Lỗi tải danh sách chính sẽ hiển thị thông báo rõ ràng ở card bên dưới
      })
      .finally(() => {
        if (active) setStatsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshTick]);

  // Tải danh sách hồ sơ theo bộ lọc và phân trang
  useEffect(() => {
    let active = true;
    setLoading(true);

    const params: CaseSearchParams = {
      page,
      limit,
    };
    if (debouncedKeyword) params.keyword = debouncedKeyword;
    if (statusFilter) params.status = statusFilter;
    if (assigneeFilter) params.assignee_id = assigneeFilter;
    if (dateRange?.[0]) params.from = dateRange[0].startOf('day').toISOString();
    if (dateRange?.[1]) params.to = dateRange[1].format('YYYY-MM-DD');

    getCases(params)
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setTotal(res.total);
        setError('');

        setKnownAssignees((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const item of res.items) {
            if (item.assignee_id && item.assignee_name && !next[item.assignee_id]) {
              next[item.assignee_id] = item.assignee_name;
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      })
      .catch((e: unknown) => {
        if (active) setError(getErrorMessage(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, limit, debouncedKeyword, statusFilter, assigneeFilter, dateRange, refreshTick]);

  const assigneeOptions = useMemo(() => {
    const entries = Object.entries(knownAssignees).map(([id, fullName]) => ({
      value: id,
      label: fullName,
    }));
    entries.sort((a, b) => a.label.localeCompare(b.label, 'vi'));

    const trimmedSearch = assigneeSearch.trim();
    if (UUID_REGEX.test(trimmedSearch) && !knownAssignees[trimmedSearch]) {
      entries.unshift({
        value: trimmedSearch,
        label: `Lọc theo ID: ${trimmedSearch}`,
      });
    }
    return entries;
  }, [knownAssignees, assigneeSearch]);

  const hasActiveFilters = Boolean(
    keywordInput.trim() || statusFilter || assigneeFilter || dateRange?.[0] || dateRange?.[1],
  );

  const handleResetFilters = () => {
    setKeywordInput('');
    setDebouncedKeyword('');
    setStatusFilter(undefined);
    setAssigneeFilter(undefined);
    setAssigneeSearch('');
    setDateRange(null);
    setPage(1);
  };

  const handleOpenDetail = async (record: CaseSummary) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailError('');
    setSelectedCase(null);
    try {
      const detail = await getCaseById(record.id);
      setSelectedCase(detail);
    } catch (e: unknown) {
      setDetailError(getErrorMessage(e));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCreateSubmit = async (values: CreateCaseFormValues) => {
    setCreating(true);
    try {
      const payload: CreateCaseInput = {
        title: values.title.trim(),
      };
      if (values.occurred_at) payload.occurred_at = values.occurred_at.toISOString();
      if (values.location?.trim()) payload.location = values.location.trim();
      if (values.summary?.trim()) payload.summary = values.summary.trim();
      if (values.assignee_id) payload.assignee_id = values.assignee_id;

      const created = await createCase(payload);
      message.success(`Đã tạo hồ sơ ${created.code}`);
      setCreateOpen(false);
      createForm.resetFields();
      setPage(1);
      setRefreshTick((t) => t + 1);
    } catch (e: unknown) {
      message.error(getErrorMessage(e));
    } finally {
      setCreating(false);
    }
  };

  const columns: TableColumnsType<CaseSummary> = [
    {
      title: 'Hồ sơ',
      dataIndex: 'code',
      width: 150,
      render: (code: string) => <span className="case-code-cell">{code}</span>,
    },
    {
      title: 'Tiêu đề',
      dataIndex: 'title',
      ellipsis: true,
    },
    {
      title: 'Người phụ trách',
      dataIndex: 'assignee_name',
      width: 180,
      render: (name: string | null) =>
        name ? name : <Typography.Text type="secondary">Chưa phân công</Typography.Text>,
    },
    {
      title: 'Ngày tiếp nhận',
      dataIndex: 'created_at',
      width: 140,
      render: (value: string) => (value ? dayjs(value).format('DD/MM/YYYY') : '—'),
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      width: 190,
      align: 'center',
      render: (status: CaseStatus) => {
        const meta = STATUS_META[status];
        return <Tag className={meta.badgeClass}>{meta.label}</Tag>;
      },
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 130,
      align: 'center',
      render: (_: unknown, record: CaseSummary) => (
        <Button type="link" className="case-action-link" onClick={() => void handleOpenDetail(record)}>
          Xem hồ sơ
        </Button>
      ),
    },
  ];

  const startIndex = total === 0 ? 0 : (page - 1) * limit + 1;
  const endIndex = Math.min(page * limit, total);

  return (
    <div className="cases-page">
      {canCreateCase && (
        <div className="cases-top-actions">
          <Button
            type="primary"
            icon={<PlusOutlined />}
            className="cases-create-btn"
            onClick={() => setCreateOpen(true)}
          >
            Tạo hồ sơ mới
          </Button>
        </div>
      )}

      <section className="cases-summary-grid" aria-label="Thống kê hồ sơ">
        <div className="cases-stat-card">
          <div className="cases-stat-icon cases-stat-icon-doc">
            <FileTextOutlined />
          </div>
          <div className="cases-stat-meta">
            <span className="cases-stat-label">Tổng số hồ sơ</span>
            <strong className="cases-stat-value">{statsLoading ? '—' : stats.total}</strong>
          </div>
        </div>

        <div className="cases-stat-card">
          <div className="cases-stat-icon cases-stat-icon-wait">
            <ClockCircleOutlined />
          </div>
          <div className="cases-stat-meta">
            <span className="cases-stat-label">Hồ sơ chờ xử lý</span>
            <strong className="cases-stat-value">{statsLoading ? '—' : stats.pending}</strong>
          </div>
        </div>

        <div className="cases-stat-card">
          <div className="cases-stat-icon cases-stat-icon-done">
            <CheckCircleOutlined />
          </div>
          <div className="cases-stat-meta">
            <span className="cases-stat-label">Hồ sơ đã hoàn tất</span>
            <strong className="cases-stat-value">{statsLoading ? '—' : stats.completed}</strong>
          </div>
        </div>
      </section>

      <Card className="cases-section-card" bordered={false}>
        <div className="cases-section-header">
          <Typography.Title level={4} className="cases-section-title">
            Danh sách hồ sơ
          </Typography.Title>
        </div>

        <div className="cases-section-body">
          <div className="cases-filter-grid">
            <div className="cases-filter-field">
              <label className="cases-filter-label" htmlFor="filter-keyword">
                Tìm kiếm hồ sơ
              </label>
              <Input
                id="filter-keyword"
                allowClear
                prefix={<SearchOutlined />}
                placeholder="Nhập mã hoặc tiêu đề hồ sơ"
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                onPressEnter={() => {
                  const trimmed = keywordInput.trim();
                  setDebouncedKeyword(trimmed);
                  setPage(1);
                }}
              />
            </div>

            <div className="cases-filter-field">
              <label className="cases-filter-label" htmlFor="filter-date-range">
                Thời gian tiếp nhận
              </label>
              <RangePicker
                id="filter-date-range"
                className="cases-filter-control"
                format="DD/MM/YYYY"
                placeholder={['Từ ngày', 'Đến ngày']}
                allowEmpty={[true, true]}
                value={dateRange}
                onChange={(values) => {
                  setDateRange(values);
                  setPage(1);
                }}
              />
            </div>

            <div className="cases-filter-field">
              <label className="cases-filter-label" htmlFor="filter-status">
                Trạng thái
              </label>
              <Select<CaseStatus>
                id="filter-status"
                className="cases-filter-control"
                allowClear
                placeholder="Tất cả trạng thái"
                options={STATUS_OPTIONS}
                value={statusFilter}
                onChange={(value) => {
                  setStatusFilter(value);
                  setPage(1);
                }}
              />
            </div>

            <div className="cases-filter-field">
              <label className="cases-filter-label" htmlFor="filter-assignee">
                Người phụ trách
              </label>
              <Select<string>
                id="filter-assignee"
                className="cases-filter-control"
                allowClear
                showSearch
                optionFilterProp="label"
                placeholder="Tất cả người phụ trách"
                options={assigneeOptions}
                value={assigneeFilter}
                onSearch={setAssigneeSearch}
                onChange={(value) => {
                  setAssigneeFilter(value);
                  setAssigneeSearch('');
                  setPage(1);
                }}
                notFoundContent="Chưa có người phụ trách phù hợp (có thể nhập UUID)"
              />
            </div>

            <div className="cases-filter-actions">
              <Button
                className="cases-reset-btn"
                onClick={handleResetFilters}
                disabled={!hasActiveFilters}
              >
                Đặt lại
              </Button>
            </div>
          </div>

          {error && <Alert type="error" message={error} showIcon className="cases-error-alert" />}

          <Table<CaseSummary>
            className="cases-table"
            rowKey="id"
            columns={columns}
            dataSource={items}
            loading={loading}
            pagination={false}
            scroll={{ x: 760 }}
            locale={{
              emptyText: (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="Không tìm thấy hồ sơ phù hợp"
                />
              ),
            }}
          />

          <div className="cases-pagination-bar">
            <Typography.Text className="cases-pagination-summary">
              {total === 0
                ? 'Hiển thị 0 trong tổng số 0 hồ sơ'
                : `Hiển thị ${startIndex} - ${endIndex} trong tổng số ${total} hồ sơ`}
            </Typography.Text>

            <Pagination
              current={page}
              pageSize={limit}
              total={total}
              showSizeChanger
              pageSizeOptions={[6, 10, 20, 50]}
              onChange={(nextPage, nextLimit) => {
                setPage(nextLimit === limit ? nextPage : 1);
                setLimit(nextLimit);
              }}
            />
          </div>
        </div>
      </Card>

      <Modal
        title="Tạo hồ sơ mới"
        open={createOpen}
        onCancel={() => {
          setCreateOpen(false);
          createForm.resetFields();
        }}
        onOk={() => createForm.submit()}
        okText="Tạo hồ sơ"
        cancelText="Hủy"
        confirmLoading={creating}
        destroyOnClose
      >
        <Form<CreateCaseFormValues>
          form={createForm}
          layout="vertical"
          onFinish={(values) => void handleCreateSubmit(values)}
        >
          <Form.Item
            name="title"
            label="Tiêu đề hồ sơ"
            rules={[
              { required: true, whitespace: true, message: 'Vui lòng nhập tiêu đề hồ sơ' },
              { max: 255, message: 'Tiêu đề tối đa 255 ký tự' },
            ]}
          >
            <Input placeholder="Ví dụ: Mất trộm xe mô tô tại bãi giữ xe Khu A" />
          </Form.Item>

          <Form.Item name="occurred_at" label="Thời điểm xảy ra">
            <DatePicker
              showTime
              format="DD/MM/YYYY HH:mm"
              placeholder="Chọn ngày giờ xảy ra"
              className="cases-filter-control"
            />
          </Form.Item>

          <Form.Item
            name="location"
            label="Địa điểm"
            rules={[{ max: 255, message: 'Địa điểm tối đa 255 ký tự' }]}
          >
            <Input placeholder="Ví dụ: Quận Bình Thạnh, TP.HCM" />
          </Form.Item>

          <Form.Item name="assignee_id" label="Người phụ trách">
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="Chưa phân công"
              options={assigneeOptions}
            />
          </Form.Item>

          <Form.Item name="summary" label="Tóm tắt ban đầu">
            <Input.TextArea rows={3} placeholder="Nhập mô tả tóm tắt diễn biến ban đầu" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={selectedCase ? `Chi tiết hồ sơ ${selectedCase.code}` : 'Chi tiết hồ sơ'}
        open={detailOpen}
        onCancel={() => setDetailOpen(false)}
        footer={
          <Button type="primary" onClick={() => setDetailOpen(false)}>
            Đóng
          </Button>
        }
        width={720}
      >
        {detailLoading ? (
          <div className="cases-detail-loading">
            <Spin tip="Đang tải chi tiết hồ sơ..." />
          </div>
        ) : detailError ? (
          <Alert type="error" message={detailError} showIcon />
        ) : selectedCase ? (
          <div className="cases-detail-content">
            <Descriptions bordered column={1} size="small">
              <Descriptions.Item label="Mã hồ sơ">{selectedCase.code}</Descriptions.Item>
              <Descriptions.Item label="Tiêu đề">{selectedCase.title}</Descriptions.Item>
              <Descriptions.Item label="Trạng thái">
                <Tag className={STATUS_META[selectedCase.status].badgeClass}>
                  {STATUS_META[selectedCase.status].label}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Người phụ trách">
                {selectedCase.assignee_name || 'Chưa phân công'}
              </Descriptions.Item>
              <Descriptions.Item label="Ngày tiếp nhận">
                {dayjs(selectedCase.created_at).format('DD/MM/YYYY HH:mm')}
              </Descriptions.Item>
              <Descriptions.Item label="Thời điểm xảy ra">
                {selectedCase.occurred_at
                  ? dayjs(selectedCase.occurred_at).format('DD/MM/YYYY HH:mm')
                  : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Địa điểm">{selectedCase.location || '—'}</Descriptions.Item>
              <Descriptions.Item label="Tóm tắt">{selectedCase.summary || '—'}</Descriptions.Item>
            </Descriptions>

            {selectedCase.activities.length > 0 && (
              <div className="cases-detail-activities">
                <Typography.Title level={5}>Diễn biến xử lý</Typography.Title>
                <Timeline
                  items={selectedCase.activities.map((activity) => ({
                    children: (
                      <div>
                        <Typography.Text strong>
                          {activity.actor_name || activity.actor_id}
                        </Typography.Text>{' '}
                        <Typography.Text type="secondary">
                          ({dayjs(activity.created_at).format('DD/MM/YYYY HH:mm')})
                        </Typography.Text>
                        <div>{activity.content || 'Cập nhật trạng thái'}</div>
                      </div>
                    ),
                  }))}
                />
              </div>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
