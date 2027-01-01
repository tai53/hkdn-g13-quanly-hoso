import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DeleteOutlined,
  DownloadOutlined,
  EyeOutlined,
  FileImageOutlined,
  FilePdfOutlined,
  FileTextOutlined,
  SettingOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons';
import {
  Alert,
  App as AntApp,
  Breadcrumb,
  Button,
  Card,
  Descriptions,
  Empty,
  Form,
  Input,
  Modal,
  Select,
  Spin,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import type { TableColumnsType } from 'antd';
import dayjs from 'dayjs';
import { createCaseActivity, getCaseById } from '../api/cases.api';
import { getErrorMessage } from '../api/client';
import { STATUS_META, STATUS_OPTIONS } from '../constants/caseStatus';
import type { AuthUser } from '../types/auth';
import type {
  CaseActivityItem,
  CaseAttachmentItem,
  CaseDetail,
  CaseStatus,
  CaseSubjectItem,
  CaseVehicleItem,
} from '../types/cases';

interface CaseOfficerDetailViewProps {
  caseId: string;
  user: AuthUser;
  onBack: () => void;
  onCaseUpdated: () => void;
}

type DetailTabKey = 'info' | 'relations' | 'attachments' | 'activities';

interface ActivityFormValues {
  content?: string;
  new_status?: CaseStatus;
}

function formatDate(value: string | null | undefined): string {
  return value ? dayjs(value).format('DD/MM/YYYY') : '—';
}

function formatDateTimeDash(value: string | null | undefined): string {
  return value ? dayjs(value).format('DD/MM/YYYY – HH:mm') : '—';
}

function formatDateTimeSpace(value: string | null | undefined): string {
  return value ? dayjs(value).format('DD/MM/YYYY HH:mm') : '—';
}

function formatFileSize(sizeValue: number | string): string {
  const bytes = typeof sizeValue === 'string' ? Number(sizeValue) : sizeValue;
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function formatFileTypeLabel(attachment: CaseAttachmentItem): string {
  const ext = attachment.file_name.split('.').pop()?.trim().toUpperCase();
  if (ext && ext.length <= 5) return ext;
  return attachment.file_type;
}

function renderAttachmentIcon(attachment: CaseAttachmentItem) {
  if (attachment.file_type === 'IMAGE') {
    return <FileImageOutlined className="cbxl-att-icon cbxl-att-icon-image" />;
  }
  if (attachment.file_type === 'VIDEO') {
    return <VideoCameraOutlined className="cbxl-att-icon cbxl-att-icon-video" />;
  }
  if (attachment.mime_type === 'application/pdf') {
    return <FilePdfOutlined className="cbxl-att-icon cbxl-att-icon-pdf" />;
  }
  return <FileTextOutlined className="cbxl-att-icon" />;
}

function getActivityHeading(activity: CaseActivityItem): { title: string; source: string } {
  if (activity.new_status === 'IN_PROGRESS' && activity.old_status === 'RECEIVED') {
    return { title: 'Tiếp nhận xử lý', source: 'Sự kiện hệ thống tự động' };
  }
  if (activity.new_status === 'RECEIVED' && activity.old_status === null) {
    return { title: 'Tiếp nhận hồ sơ', source: 'Sự kiện hệ thống tự động' };
  }
  if (activity.new_status === 'COMPLETED') {
    return { title: 'Hoàn tất xử lý', source: 'Sự kiện hệ thống tự động' };
  }
  return { title: 'Ghi nhận diễn biến', source: 'Diễn biến do cán bộ ghi nhận' };
}

export default function CaseOfficerDetailView({
  caseId,
  user,
  onBack,
  onCaseUpdated,
}: CaseOfficerDetailViewProps) {
  const { message } = AntApp.useApp();
  const [form] = Form.useForm<ActivityFormValues>();

  const [detail, setDetail] = useState<CaseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<DetailTabKey>('info');

  // Modal xem chi tiết đối tượng / phương tiện / tài liệu theo SQL
  const [viewingSubject, setViewingSubject] = useState<CaseSubjectItem | null>(null);
  const [viewingVehicle, setViewingVehicle] = useState<CaseVehicleItem | null>(null);
  const [viewingAttachment, setViewingAttachment] = useState<CaseAttachmentItem | null>(null);

  // Modal ghi nhận diễn biến (gọi API thật POST /api/cases/:id/activities)
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [activitySubmitting, setActivitySubmitting] = useState(false);

  const canCreateActivity = user.permissions.includes('ACTIVITY_CREATE');

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getCaseById(caseId);
      setDetail(data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    setActiveTab('info');
    void loadDetail();
  }, [loadDetail]);

  const notifyTodo = (featureName: string) => {
    message.info(`TODO: Chức năng "${featureName}" đang chờ tích hợp API backend.`);
  };

  const handleOpenActivityModal = () => {
    form.resetFields();
    setActivityModalOpen(true);
  };

  const handleSubmitActivity = async (values: ActivityFormValues) => {
    if (!detail) return;
    const trimmedContent = values.content?.trim();
    const newStatus = values.new_status;
    if (!trimmedContent && !newStatus) {
      message.warning('Vui lòng nhập nội dung diễn biến hoặc chọn trạng thái mới.');
      return;
    }

    setActivitySubmitting(true);
    try {
      await createCaseActivity(detail.id, {
        content: trimmedContent || undefined,
        new_status: newStatus,
      });
      message.success('Đã ghi nhận diễn biến xử lý thành công.');
      setActivityModalOpen(false);
      await loadDetail();
      onCaseUpdated();
    } catch (err) {
      message.error(getErrorMessage(err));
    } finally {
      setActivitySubmitting(false);
    }
  };

  const subjectColumns: TableColumnsType<CaseSubjectItem> = useMemo(
    () => [
      {
        title: 'Mã đối tượng',
        key: 'subject_code',
        width: 145,
        render: (_value, record, index) => (
          <span className="case-code-cell" title={record.id}>
            {`DT-${String(index + 1).padStart(3, '0')}`}
          </span>
        ),
      },
      {
        title: 'Họ và tên',
        dataIndex: 'full_name',
        key: 'full_name',
      },
      {
        title: 'Mã định danh',
        dataIndex: 'identification_info',
        key: 'identification_info',
        render: (value: string | null) => value || '—',
      },
      {
        title: 'Vai trò',
        dataIndex: 'role_in_case',
        key: 'role_in_case',
        render: (value: string | null | undefined) => value || '—',
      },
      {
        title: 'Thao tác',
        key: 'actions',
        width: 240,
        align: 'center',
        render: (_value, record) => (
          <div className="cbxl-row-actions">
            <Button
              size="small"
              className="cbxl-btn-view"
              onClick={() => setViewingSubject(record)}
            >
              Xem
            </Button>
            <Button
              size="small"
              className="cbxl-btn-edit"
              onClick={() => notifyTodo('Sửa đối tượng')}
            >
              Sửa
            </Button>
            <Button
              size="small"
              className="cbxl-btn-unlink"
              onClick={() => notifyTodo('Gỡ liên kết đối tượng')}
            >
              Gỡ liên kết
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  const vehicleColumns: TableColumnsType<CaseVehicleItem> = useMemo(
    () => [
      {
        title: 'Mã phương tiện',
        key: 'vehicle_code',
        width: 145,
        render: (_value, record, index) => (
          <span className="case-code-cell" title={record.id}>
            {`PT-${String(index + 1).padStart(3, '0')}`}
          </span>
        ),
      },
      {
        title: 'Biển số',
        dataIndex: 'plate_number',
        key: 'plate_number',
        render: (value: string | null) => value || '—',
      },
      {
        title: 'Loại phương tiện',
        dataIndex: 'vehicle_type',
        key: 'vehicle_type',
        render: (value: string | null) => value || '—',
      },
      {
        title: 'Đặc điểm nhận dạng',
        dataIndex: 'identification_features',
        key: 'identification_features',
        ellipsis: true,
        render: (value: string | null) => value || '—',
      },
      {
        title: 'Thao tác',
        key: 'actions',
        width: 240,
        align: 'center',
        render: (_value, record) => (
          <div className="cbxl-row-actions">
            <Button
              size="small"
              className="cbxl-btn-view"
              onClick={() => setViewingVehicle(record)}
            >
              Xem
            </Button>
            <Button
              size="small"
              className="cbxl-btn-edit"
              onClick={() => notifyTodo('Sửa phương tiện')}
            >
              Sửa
            </Button>
            <Button
              size="small"
              className="cbxl-btn-unlink"
              onClick={() => notifyTodo('Gỡ liên kết phương tiện')}
            >
              Gỡ liên kết
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  const attachmentColumns: TableColumnsType<CaseAttachmentItem> = useMemo(
    () => [
      {
        title: 'Tên tài liệu',
        dataIndex: 'file_name',
        key: 'file_name',
        render: (_value: string, record) => (
          <div className="cbxl-att-name-cell">
            {renderAttachmentIcon(record)}
            <span>{record.file_name}</span>
          </div>
        ),
      },
      {
        title: 'Loại tệp',
        key: 'file_type',
        width: 110,
        align: 'center',
        render: (_value, record) => formatFileTypeLabel(record),
      },
      {
        title: 'Dung lượng',
        dataIndex: 'size',
        key: 'size',
        width: 120,
        align: 'center',
        render: (value: number | string) => formatFileSize(value),
      },
      {
        title: 'Ngày tải lên',
        dataIndex: 'created_at',
        key: 'created_at',
        width: 140,
        align: 'center',
        render: (value: string) => formatDate(value),
      },
      {
        title: 'Người tải lên',
        dataIndex: 'uploaded_by_name',
        key: 'uploaded_by_name',
        width: 165,
        align: 'center',
        render: (value: string | null | undefined) => value || '—',
      },
      {
        title: 'Thao tác',
        key: 'actions',
        width: 150,
        align: 'center',
        render: (_value, record) => (
          <div className="cbxl-row-actions">
            <Button
              size="small"
              className="cbxl-icon-action"
              aria-label="Xem thông tin tài liệu"
              icon={<EyeOutlined />}
              onClick={() => setViewingAttachment(record)}
            />
            <Button
              size="small"
              className="cbxl-icon-action cbxl-icon-action-download"
              aria-label="Tải xuống tài liệu"
              icon={<DownloadOutlined />}
              onClick={() => notifyTodo('Tải xuống tài liệu')}
            />
            <Button
              size="small"
              className="cbxl-icon-action cbxl-icon-action-delete"
              aria-label="Gỡ tài liệu"
              icon={<DeleteOutlined />}
              onClick={() => notifyTodo('Gỡ tài liệu đính kèm')}
            />
          </div>
        ),
      },
    ],
    [],
  );

  if (loading) {
    return (
      <div className="cases-detail-loading">
        <Spin />
        <Typography.Text type="secondary">Đang tải chi tiết hồ sơ...</Typography.Text>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="cbxl-detail-error">
        <Alert
          type="error"
          showIcon
          message="Không tải được chi tiết hồ sơ"
          description={error || 'Không có dữ liệu hồ sơ'}
          action={
            <div className="cbxl-row-actions">
              <Button size="small" onClick={() => void loadDetail()}>
                Thử lại
              </Button>
              <Button size="small" type="primary" onClick={onBack}>
                Quay lại danh sách
              </Button>
            </div>
          }
        />
      </div>
    );
  }

  const statusMeta = STATUS_META[detail.status] ?? {
    label: detail.status,
    badgeClass: 'case-status-pill case-status-received',
  };

  // Backend trả diễn biến mới nhất trước; đảo lại để lấy lần tiếp nhận / nhận xử lý đầu tiên
  const activitiesOldestFirst = [...detail.activities].reverse();
  const receivedActivity = activitiesOldestFirst.find((item) => item.new_status === 'RECEIVED');
  const assignedActivity = activitiesOldestFirst.find(
    (item) => item.old_status === 'RECEIVED' && item.new_status === 'IN_PROGRESS',
  );
  // Dữ liệu cũ chưa có created_by thì lấy người thực hiện diễn biến tiếp nhận
  const intakeOfficerName = detail.created_by_name || receivedActivity?.actor_name || '—';
  // Không có diễn biến nhận xử lý thì để "—", không suy ra từ updated_at
  const assignedAtText = formatDateTimeDash(assignedActivity?.created_at);

  const nextStatusOptions = STATUS_OPTIONS.filter((opt) => opt.value !== detail.status);

  return (
    <div className="cbxl-detail-page">
      <Breadcrumb
        className="cbxl-breadcrumb"
        items={[
          {
            title: (
              <button type="button" className="cbxl-breadcrumb-link" onClick={onBack}>
                Quản lý hồ sơ
              </button>
            ),
          },
          {
            title: (
              <button type="button" className="cbxl-breadcrumb-link" onClick={onBack}>
                Danh sách hồ sơ
              </button>
            ),
          },
          { title: 'Chi tiết hồ sơ' },
        ]}
      />

      <div className="cbxl-detail-header">
        <div className="cbxl-detail-heading">
          <Typography.Title level={3} className="cbxl-page-title">
            {detail.title}
          </Typography.Title>
          <Typography.Text className="cbxl-detail-subtitle">
            {`Hồ sơ: ${detail.code} - Ngày tạo: ${formatDate(detail.created_at)}`}
          </Typography.Text>
        </div>

        <div className="cbxl-detail-header-actions">
          <Tag className={statusMeta.badgeClass}>{statusMeta.label}</Tag>
          <Button className="cbxl-back-btn" onClick={onBack}>
            Quay lại danh sách
          </Button>
        </div>
      </div>

      <Tabs
        className="cbxl-detail-tabs"
        activeKey={activeTab}
        onChange={(key) => setActiveTab(key as DetailTabKey)}
        items={[
          {
            key: 'info',
            label: '1. Thông tin chung',
            children: (
              <Card variant="borderless" className="cases-section-card">
                <div className="cases-section-header">
                  <Typography.Title level={5} className="cases-section-title">
                    Thông tin chung của hồ sơ
                  </Typography.Title>
                </div>

                <div className="cases-section-body">
                  <div className="cbxl-info-grid cbxl-info-grid-3">
                    <div className="cbxl-info-field">
                      <span className="cbxl-info-label">MÃ HỒ SƠ</span>
                      <div className="cbxl-info-value">{detail.code}</div>
                    </div>
                    <div className="cbxl-info-field cbxl-info-span-2">
                      <span className="cbxl-info-label">TIÊU ĐỀ VỤ VIỆC</span>
                      <div className="cbxl-info-value">{detail.title}</div>
                    </div>
                  </div>

                  <div className="cbxl-info-grid cbxl-info-grid-3">
                    <div className="cbxl-info-field">
                      <span className="cbxl-info-label">NGÀY TẠO</span>
                      <div className="cbxl-info-value">{formatDate(detail.created_at)}</div>
                    </div>
                    <div className="cbxl-info-field">
                      <span className="cbxl-info-label">THỜI ĐIỂM XẢY RA</span>
                      <div className="cbxl-info-value">
                        {formatDateTimeDash(detail.occurred_at)}
                      </div>
                    </div>
                    <div className="cbxl-info-field">
                      <span className="cbxl-info-label">TRẠNG THÁI</span>
                      <div className="cbxl-info-value">
                        <Tag className={statusMeta.badgeClass}>{statusMeta.label}</Tag>
                      </div>
                    </div>
                  </div>

                  <div className="cbxl-info-field cbxl-info-block">
                    <span className="cbxl-info-label">ĐỊA ĐIỂM XẢY RA</span>
                    <div className="cbxl-info-value">{detail.location || '—'}</div>
                  </div>

                  <div className="cbxl-info-field cbxl-info-block">
                    <span className="cbxl-info-label">TÓM TẮT NỘI DUNG VỤ VIỆC</span>
                    <div className="cbxl-summary-box">{detail.summary || '—'}</div>
                  </div>

                  <div className="cbxl-info-grid cbxl-info-grid-3 cbxl-info-footer-grid">
                    <div className="cbxl-info-field">
                      <span className="cbxl-info-label">CÁN BỘ TIẾP NHẬN</span>
                      <div className="cbxl-info-value">{intakeOfficerName}</div>
                    </div>
                    <div className="cbxl-info-field">
                      <span className="cbxl-info-label">CÁN BỘ XỬ LÝ</span>
                      <div className="cbxl-info-value">
                        {detail.assignee_name || 'Chưa phân công'}
                      </div>
                    </div>
                    <div className="cbxl-info-field">
                      <span className="cbxl-info-label">NGÀY TIẾP NHẬN XỬ LÝ</span>
                      <div className="cbxl-info-value">{assignedAtText}</div>
                    </div>
                  </div>
                </div>
              </Card>
            ),
          },
          {
            key: 'relations',
            label: '2. Đối tượng và phương tiện liên quan',
            children: (
              <div className="cbxl-tab-stack">
                <Card variant="borderless" className="cases-section-card">
                  <div className="cases-section-header">
                    <Typography.Title level={5} className="cases-section-title">
                      Đối tượng liên quan
                    </Typography.Title>
                  </div>
                  <div className="cases-section-body">
                    <div className="cbxl-section-toolbar">
                      <Typography.Text strong className="cbxl-section-toolbar-title">
                        Danh sách đối tượng được liên kết với hồ sơ
                      </Typography.Text>
                      <Button
                        type="primary"
                        className="cases-create-btn"
                        onClick={() => notifyTodo('Thêm đối tượng')}
                      >
                        Thêm đối tượng
                      </Button>
                    </div>
                    <Table<CaseSubjectItem>
                      rowKey="id"
                      className="cases-table"
                      columns={subjectColumns}
                      dataSource={detail.subjects}
                      pagination={false}
                      scroll={{ x: 760 }}
                      locale={{
                        emptyText: (
                          <Empty
                            image={Empty.PRESENTED_IMAGE_SIMPLE}
                            description="Chưa có đối tượng liên quan"
                          />
                        ),
                      }}
                    />
                  </div>
                </Card>

                <Card variant="borderless" className="cases-section-card">
                  <div className="cases-section-header">
                    <Typography.Title level={5} className="cases-section-title">
                      Phương tiện liên quan
                    </Typography.Title>
                  </div>
                  <div className="cases-section-body">
                    <div className="cbxl-section-toolbar">
                      <Typography.Text strong className="cbxl-section-toolbar-title">
                        Danh sách phương tiện được liên kết với hồ sơ
                      </Typography.Text>
                      <Button
                        type="primary"
                        className="cases-create-btn"
                        onClick={() => notifyTodo('Thêm phương tiện')}
                      >
                        Thêm phương tiện
                      </Button>
                    </div>
                    <Table<CaseVehicleItem>
                      rowKey="id"
                      className="cases-table"
                      columns={vehicleColumns}
                      dataSource={detail.vehicles}
                      pagination={false}
                      scroll={{ x: 760 }}
                      locale={{
                        emptyText: (
                          <Empty
                            image={Empty.PRESENTED_IMAGE_SIMPLE}
                            description="Chưa có phương tiện liên quan"
                          />
                        ),
                      }}
                    />
                  </div>
                </Card>
              </div>
            ),
          },
          {
            key: 'attachments',
            label: '3. Tài liệu đính kèm',
            children: (
              <Card variant="borderless" className="cases-section-card">
                <div className="cases-section-header">
                  <Typography.Title level={5} className="cases-section-title">
                    Tài liệu đính kèm hồ sơ
                  </Typography.Title>
                </div>
                <div className="cases-section-body">
                  <div className="cbxl-section-toolbar">
                    <Typography.Text strong className="cbxl-section-toolbar-title">
                      Danh sách tài liệu được liên kết với hồ sơ
                    </Typography.Text>
                    <Button
                      type="primary"
                      className="cases-create-btn"
                      onClick={() => notifyTodo('Thêm tài liệu')}
                    >
                      Thêm tài liệu
                    </Button>
                  </div>
                  <Table<CaseAttachmentItem>
                    rowKey="id"
                    className="cases-table"
                    columns={attachmentColumns}
                    dataSource={detail.attachments}
                    pagination={false}
                    scroll={{ x: 760 }}
                    locale={{
                      emptyText: (
                        <Empty
                          image={Empty.PRESENTED_IMAGE_SIMPLE}
                          description="Chưa có tài liệu đính kèm"
                        />
                      ),
                    }}
                  />
                </div>
              </Card>
            ),
          },
          {
            key: 'activities',
            label: '4. Diễn biến xử lý',
            children: (
              <Card variant="borderless" className="cases-section-card">
                <div className="cases-section-header">
                  <Typography.Title level={5} className="cases-section-title">
                    Lịch sử diễn biến xử lý
                  </Typography.Title>
                </div>
                <div className="cases-section-body">
                  <div className="cbxl-section-toolbar">
                    <Typography.Text strong className="cbxl-section-toolbar-title">
                      Diễn biến xử lý hồ sơ
                    </Typography.Text>
                    {canCreateActivity && (
                      <Button
                        type="primary"
                        className="cases-create-btn"
                        onClick={handleOpenActivityModal}
                      >
                        Ghi nhận diễn biến
                      </Button>
                    )}
                  </div>

                  {detail.activities.length === 0 ? (
                    <Empty
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                      description="Hồ sơ chưa có diễn biến xử lý"
                    />
                  ) : (
                    <div className="cbxl-activity-list">
                      {detail.activities.map((activity) => {
                        const heading = getActivityHeading(activity);
                        const hasStatusChange = Boolean(
                          activity.new_status && activity.new_status !== activity.old_status,
                        );
                        return (
                          <div key={activity.id} className="cbxl-activity-card">
                            <div className="cbxl-activity-main">
                              <div className="cbxl-activity-icon-box">
                                <SettingOutlined />
                              </div>
                              <div className="cbxl-activity-body">
                                <div className="cbxl-activity-title-row">
                                  <Typography.Text strong className="cbxl-activity-title">
                                    {heading.title}
                                  </Typography.Text>
                                  <Typography.Text type="secondary" className="cbxl-activity-source">
                                    {heading.source}
                                  </Typography.Text>
                                </div>
                                <div className="cbxl-activity-desc">
                                  {activity.content || 'Cập nhật trạng thái hồ sơ'}
                                </div>
                                {hasStatusChange && activity.new_status && (
                                  <div className="cbxl-activity-transition">
                                    {activity.old_status
                                      ? `Thay đổi trạng thái: ${STATUS_META[activity.old_status].label} → ${STATUS_META[activity.new_status].label}`
                                      : `Trạng thái ban đầu: ${STATUS_META[activity.new_status].label}`}
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="cbxl-activity-meta">
                              <div>
                                Người thực hiện: <strong>{activity.actor_name || '—'}</strong>
                              </div>
                              <div>
                                {`Thời điểm: ${formatDateTimeSpace(activity.created_at)}`}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </Card>
            ),
          },
        ]}
      />

      <Modal
        title="Ghi nhận diễn biến xử lý"
        open={activityModalOpen}
        onCancel={() => !activitySubmitting && setActivityModalOpen(false)}
        onOk={() => form.submit()}
        okText="Lưu diễn biến"
        cancelText="Hủy"
        confirmLoading={activitySubmitting}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={(values) => void handleSubmitActivity(values)}>
          <Form.Item
            name="content"
            label="Nội dung diễn biến"
            rules={[{ max: 2000, message: 'Nội dung tối đa 2000 ký tự' }]}
          >
            <Input.TextArea
              rows={4}
              placeholder="Nhập nội dung kiểm tra, xác minh hoặc kết quả xử lý..."
            />
          </Form.Item>
          {nextStatusOptions.length > 0 && (
            <Form.Item name="new_status" label="Cập nhật trạng thái hồ sơ (tùy chọn)">
              <Select
                allowClear
                placeholder="Giữ nguyên trạng thái hiện tại"
                options={nextStatusOptions}
              />
            </Form.Item>
          )}
        </Form>
      </Modal>

      <Modal
        title={viewingSubject ? `Chi tiết đối tượng: ${viewingSubject.full_name}` : 'Chi tiết đối tượng'}
        open={Boolean(viewingSubject)}
        onCancel={() => setViewingSubject(null)}
        footer={
          <Button type="primary" onClick={() => setViewingSubject(null)}>
            Đóng
          </Button>
        }
        destroyOnHidden
      >
        {viewingSubject && (
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="Họ và tên">{viewingSubject.full_name}</Descriptions.Item>
            <Descriptions.Item label="Thông tin định danh">
              {viewingSubject.identification_info || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Vai trò trong hồ sơ">
              {viewingSubject.role_in_case || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Thông tin thêm">
              {viewingSubject.extra_info || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Ghi chú">{viewingSubject.note || '—'}</Descriptions.Item>
            <Descriptions.Item label="Ngày liên kết">
              {formatDateTimeSpace(viewingSubject.linked_at)}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Modal>

      <Modal
        title={
          viewingVehicle
            ? `Chi tiết phương tiện: ${viewingVehicle.plate_number || 'Không rõ biển số'}`
            : 'Chi tiết phương tiện'
        }
        open={Boolean(viewingVehicle)}
        onCancel={() => setViewingVehicle(null)}
        footer={
          <Button type="primary" onClick={() => setViewingVehicle(null)}>
            Đóng
          </Button>
        }
        destroyOnHidden
      >
        {viewingVehicle && (
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="Biển số">{viewingVehicle.plate_number || '—'}</Descriptions.Item>
            <Descriptions.Item label="Loại phương tiện">
              {viewingVehicle.vehicle_type || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Đặc điểm nhận dạng">
              {viewingVehicle.identification_features || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Thông tin thêm">
              {viewingVehicle.extra_info || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Ghi chú">{viewingVehicle.note || '—'}</Descriptions.Item>
            <Descriptions.Item label="Ngày liên kết">
              {formatDateTimeSpace(viewingVehicle.linked_at)}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Modal>

      <Modal
        title={viewingAttachment ? `Thông tin tài liệu: ${viewingAttachment.file_name}` : 'Thông tin tài liệu'}
        open={Boolean(viewingAttachment)}
        onCancel={() => setViewingAttachment(null)}
        footer={
          <Button type="primary" onClick={() => setViewingAttachment(null)}>
            Đóng
          </Button>
        }
        destroyOnHidden
      >
        {viewingAttachment && (
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="Tên tệp">{viewingAttachment.file_name}</Descriptions.Item>
            <Descriptions.Item label="Loại tệp">
              {`${viewingAttachment.file_type} (${viewingAttachment.mime_type})`}
            </Descriptions.Item>
            <Descriptions.Item label="Dung lượng">
              {formatFileSize(viewingAttachment.size)}
            </Descriptions.Item>
            <Descriptions.Item label="Mô tả">
              {viewingAttachment.description || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Người tải lên">
              {viewingAttachment.uploaded_by_name || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Ngày tải lên">
              {formatDateTimeSpace(viewingAttachment.created_at)}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    </div>
  );
}
