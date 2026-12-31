import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRightOutlined, CheckOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { Alert, App as AntApp, Button, Descriptions, Empty, Modal, Spin, Tag, Timeline, Typography } from 'antd';
import dayjs from 'dayjs';
import { claimCase, getCaseById } from '../api/cases.api';
import { getErrorMessage } from '../api/client';
import { STATUS_META } from '../constants/caseStatus';
import type { CaseActivityItem, CaseDetail, CaseStatus } from '../types/cases';
import CreateCaseActivityModal from './CreateCaseActivityModal';

const DATE_TIME_FORMAT = 'DD/MM/YYYY HH:mm';

/** 2 cột từ màn hình nhỏ trở lên; phải khai báo đủ các mốc, thiếu mốc nào Ant Design tự dùng mặc định 3 cột. */
const DETAIL_COLUMNS = { xs: 1, sm: 2, md: 2, lg: 2, xl: 2, xxl: 2 };

/** Màu chấm của Timeline theo trạng thái mới của diễn biến. */
const TIMELINE_COLOR: Record<CaseStatus, string> = {
  RECEIVED: 'gold',
  IN_PROGRESS: 'blue',
  COMPLETED: 'green',
};

const formatDateTime = (value: string | null | undefined) => (value ? dayjs(value).format(DATE_TIME_FORMAT) : '—');

function StatusTag({ status }: { status: CaseStatus }) {
  const meta = STATUS_META[status];
  return <Tag className={meta.badgeClass}>{meta.label}</Tag>;
}

/** Một diễn biến: người thực hiện, thời điểm, nội dung và thay đổi trạng thái (nếu có). */
function ActivityItem({ activity }: { activity: CaseActivityItem }) {
  const hasStatusChange = Boolean(activity.new_status && activity.new_status !== activity.old_status);
  const isSystemActivity = activity.old_status === null && activity.new_status === 'RECEIVED';

  return (
    <div className="case-activity">
      <div className="case-activity-header">
        <Tag color={isSystemActivity ? 'gold' : 'blue'}>
          {isSystemActivity ? 'Diễn biến hệ thống' : 'Diễn biến cán bộ'}
        </Tag>
        <Typography.Text strong>{activity.actor_name || 'Không rõ người thực hiện'}</Typography.Text>
        <Typography.Text type="secondary" className="case-activity-time">
          {formatDateTime(activity.created_at)}
        </Typography.Text>
      </div>
      <div className="case-activity-content">{activity.content || 'Cập nhật trạng thái hồ sơ'}</div>
      {hasStatusChange && activity.new_status && (
        <div className="case-activity-status">
          {activity.old_status ? (
            <>
              <StatusTag status={activity.old_status} />
              <ArrowRightOutlined className="case-activity-arrow" />
            </>
          ) : (
            <Typography.Text type="secondary">Trạng thái ban đầu:</Typography.Text>
          )}
          <StatusTag status={activity.new_status} />
        </div>
      )}
    </div>
  );
}

interface CaseDetailModalProps {
  /** UUID hoặc mã hồ sơ cần xem; null khi chưa chọn hồ sơ. */
  caseId: string | null;
  open: boolean;
  canCreateActivity?: boolean;
  onClose: () => void;
  /** Cho phép hiển thị nút "Nhận hồ sơ" khi hồ sơ chưa có người phụ trách (CBXL). */
  canClaim?: boolean;
  /** Callback gọi sau khi nhận hồ sơ thành công để đồng bộ danh sách bên ngoài. */
  onClaimSuccess?: () => void;
}

/**
 * Xem chi tiết hồ sơ (G13-073): gọi GET /cases/:id, hiển thị thông tin cơ bản
 * và lịch sử diễn biến xử lý theo thứ tự thời gian cũ đến mới.
 */
export default function CaseDetailModal({
  caseId,
  open,
  canCreateActivity = false,
  onClose,
  canClaim = false,
  onClaimSuccess,
}: CaseDetailModalProps) {
  const { message } = AntApp.useApp();
  const [detail, setDetail] = useState<CaseDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState('');
  // Chỉ nhận kết quả của lần tải mới nhất: chọn nhanh hồ sơ khác thì bỏ qua phản hồi cũ.
  const latestRequest = useRef(0);

  const loadDetail = useCallback(async (id: string) => {
    const requestId = ++latestRequest.current;
    setLoading(true);
    setError('');
    setClaimError('');
    setDetail(null);
    try {
      const data = await getCaseById(id);
      if (requestId === latestRequest.current) setDetail(data);
    } catch (e: unknown) {
      if (requestId === latestRequest.current) setError(getErrorMessage(e));
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open && caseId) {
      void loadDetail(caseId);
    }
  }, [open, caseId, loadDetail]);

  const handleClose = () => {
    latestRequest.current += 1; // bỏ qua phản hồi đang chờ của hồ sơ vừa đóng
    // Xóa dữ liệu cũ để lần mở sau không chớp nội dung của hồ sơ vừa đóng.
    setDetail(null);
    setError('');
    setClaimError('');
    setClaiming(false);
    setLoading(false);
    setActivityModalOpen(false);
    onClose();
  };

  const handleActivityCreated = (activity: CaseActivityItem) => {
    setDetail((current) => {
      if (!current || current.id !== activity.case_id) return current;
      const activities = [...current.activities.filter((item) => item.id !== activity.id), activity]
        .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id));
      return { ...current, activities };
    });
  };

  const handleClaim = async () => {
    if (!detail || claiming) return;
    setClaiming(true);
    setClaimError('');
    try {
      await claimCase(detail.id);
      message.success(`Đã nhận phụ trách hồ sơ ${detail.code}`);
      await loadDetail(detail.id);
      onClaimSuccess?.();
    } catch (e: unknown) {
      setClaimError(getErrorMessage(e));
    } finally {
      setClaiming(false);
    }
  };

  const renderBody = () => {
    if (loading) {
      return (
        <div className="cases-detail-loading">
          <Spin />
          <Typography.Text type="secondary">Đang tải chi tiết hồ sơ...</Typography.Text>
        </div>
      );
    }

    if (error) {
      return (
        <Alert
          type="error"
          showIcon
          message="Không tải được chi tiết hồ sơ"
          description={error}
          action={
            caseId ? (
              <Button size="small" icon={<ReloadOutlined />} onClick={() => void loadDetail(caseId)}>
                Thử lại
              </Button>
            ) : undefined
          }
        />
      );
    }

    if (!detail) return null;
    const orderedActivities = [...detail.activities].sort(
      (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id),
    );

    return (
      <div className="cases-detail-content">
        {claimError && (
          <Alert
            type="error"
            showIcon
            className="cases-error-alert"
            message="Không thể nhận hồ sơ"
            description={claimError}
          />
        )}
        <section className="case-detail-section" aria-label="Thông tin cơ bản">
          <Typography.Title level={5} className="case-detail-section-title">
            Thông tin cơ bản
          </Typography.Title>
          <Descriptions bordered size="small" column={DETAIL_COLUMNS}>
            <Descriptions.Item label="Mã hồ sơ">
              <span className="case-code-cell">{detail.code}</span>
            </Descriptions.Item>
            <Descriptions.Item label="Trạng thái">
              <StatusTag status={detail.status} />
            </Descriptions.Item>
            <Descriptions.Item label="Tiêu đề" span="filled">
              {detail.title}
            </Descriptions.Item>
            <Descriptions.Item label="Người phụ trách">
              {detail.assignee_name || <Typography.Text type="secondary">Chưa phân công</Typography.Text>}
            </Descriptions.Item>
            <Descriptions.Item label="Ngày tiếp nhận">{formatDateTime(detail.created_at)}</Descriptions.Item>
            <Descriptions.Item label="Thời điểm xảy ra">{formatDateTime(detail.occurred_at)}</Descriptions.Item>
            <Descriptions.Item label="Cập nhật lần cuối">{formatDateTime(detail.updated_at)}</Descriptions.Item>
            <Descriptions.Item label="Địa điểm" span="filled">
              {detail.location || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Tóm tắt" span="filled">
              <div className="case-detail-summary">{detail.summary || '—'}</div>
            </Descriptions.Item>
          </Descriptions>
        </section>

        <section className="case-detail-section" aria-label="Diễn biến xử lý">
          <div className="case-detail-activity-heading">
            <Typography.Title level={5} className="case-detail-section-title">
              Diễn biến xử lý ({detail.activities.length})
            </Typography.Title>
            {canCreateActivity && (
              <Button
                type="primary"
                size="small"
                icon={<PlusOutlined />}
                onClick={() => setActivityModalOpen(true)}
              >
                Ghi nhận diễn biến
              </Button>
            )}
          </div>
          {detail.activities.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Hồ sơ chưa có diễn biến xử lý" />
          ) : (
            <Timeline
              className="case-activity-timeline"
              items={orderedActivities.map((activity) => ({
                key: activity.id,
                color: activity.new_status ? TIMELINE_COLOR[activity.new_status] : 'gray',
                children: <ActivityItem activity={activity} />,
              }))}
            />
          )}
        </section>
      </div>
    );
  };

  const showClaimButton = Boolean(
    canClaim && detail && detail.assignee_id === null && detail.status === 'RECEIVED',
  );

  return (
    <>
      <Modal
        title={detail ? `Chi tiết hồ sơ ${detail.code}` : 'Chi tiết hồ sơ'}
        open={open}
        onCancel={handleClose}
        footer={
          <>
            {showClaimButton && (
              <Button
                type="primary"
                icon={<CheckOutlined />}
                loading={claiming}
                onClick={() => void handleClaim()}
              >
                Nhận hồ sơ
              </Button>
            )}
            <Button
              type={showClaimButton ? 'default' : 'primary'}
              disabled={claiming}
              onClick={handleClose}
            >
              Đóng
            </Button>
          </>
        }
        width={760}
        destroyOnHidden
      >
        {renderBody()}
      </Modal>
      {caseId && detail && (
        <CreateCaseActivityModal
          open={activityModalOpen}
          caseId={caseId}
          caseCode={detail.code}
          onCancel={() => setActivityModalOpen(false)}
          onCreated={handleActivityCreated}
        />
      )}
    </>
  );
}
