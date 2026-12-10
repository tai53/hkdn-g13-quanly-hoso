import { useEffect, useState } from 'react';
import { Alert, Card, Table, Tag } from 'antd';
import type { TableColumnsType } from 'antd';
import dayjs from 'dayjs';
import { getErrorMessage } from '../api/client';
import { getCases } from '../api/cases.api';
import { tagColors } from '../theme';
import type { CaseStatus, CaseSummary } from '../types/cases';

const STATUS_META: Record<CaseStatus, { label: string; color: string }> = {
  RECEIVED: { label: 'Mới tiếp nhận', color: tagColors.info },
  IN_PROGRESS: { label: 'Đang xử lý', color: tagColors.processing },
  COMPLETED: { label: 'Hoàn thành', color: tagColors.success },
};

const columns: TableColumnsType<CaseSummary> = [
  { title: 'Mã', dataIndex: 'code', width: 140 },
  { title: 'Tiêu đề', dataIndex: 'title' },
  {
    title: 'Trạng thái',
    dataIndex: 'status',
    width: 140,
    render: (v: CaseStatus) => <Tag color={STATUS_META[v].color}>{STATUS_META[v].label}</Tag>,
  },
  {
    title: 'Ngày tiếp nhận',
    dataIndex: 'occurred_at',
    width: 150,
    render: (v: string | null) => (v ? dayjs(v).format('DD/MM/YYYY') : '—'),
  },
];

export default function CasesPage() {
  const [items, setItems] = useState<CaseSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    getCases({ page, limit })
      .then((res) => {
        setItems(res.items);
        setTotal(res.total);
        setError('');
      })
      .catch((e: unknown) => setError(getErrorMessage(e)))
      .finally(() => setLoading(false));
  }, [page, limit]);

  return (
    <Card title="Danh sách vụ việc">
      {error && <Alert type="error" message={error} showIcon style={{ marginBottom: 16 }} />}
      <Table<CaseSummary>
        rowKey="id"
        columns={columns}
        dataSource={items}
        loading={loading}
        pagination={{
          current: page,
          pageSize: limit,
          total,
          showSizeChanger: true,
          onChange: (nextPage, nextLimit) => {
            setPage(nextLimit === limit ? nextPage : 1);
            setLimit(nextLimit);
          },
        }}
      />
    </Card>
  );
}
