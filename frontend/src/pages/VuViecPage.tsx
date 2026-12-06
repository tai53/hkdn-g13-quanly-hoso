import { useEffect, useState } from 'react';
import { Alert, Card, Table, Tag } from 'antd';
import type { TableColumnsType } from 'antd';
import dayjs from 'dayjs';
import { getErrorMessage } from '../api/client';
import { getVuViecList } from '../api/cases.api';
import type { TrangThaiVuViec, VuViecTomTat } from '../types/cases';

const TRANG_THAI: Record<TrangThaiVuViec, { label: string; color: string }> = {
  RECEIVED: { label: 'Mới tiếp nhận', color: 'blue' },
  IN_PROGRESS: { label: 'Đang xử lý', color: 'gold' },
  COMPLETED: { label: 'Hoàn thành', color: 'green' },
};

const columns: TableColumnsType<VuViecTomTat> = [
  { title: 'Mã', dataIndex: 'code', width: 140 },
  { title: 'Tiêu đề', dataIndex: 'title' },
  {
    title: 'Trạng thái',
    dataIndex: 'status',
    width: 140,
    render: (v: TrangThaiVuViec) => <Tag color={TRANG_THAI[v].color}>{TRANG_THAI[v].label}</Tag>,
  },
  {
    title: 'Ngày tiếp nhận',
    dataIndex: 'occurred_at',
    width: 150,
    render: (v: string | null) => (v ? dayjs(v).format('DD/MM/YYYY') : '—'),
  },
];

export default function VuViecPage() {
  const [items, setItems] = useState<VuViecTomTat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getVuViecList()
      .then(setItems)
      .catch((e: unknown) => setError(getErrorMessage(e)))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Card title="Danh sách vụ việc">
      {error && <Alert type="error" message={error} showIcon style={{ marginBottom: 16 }} />}
      <Table<VuViecTomTat> rowKey="id" columns={columns} dataSource={items} loading={loading} pagination={false} />
    </Card>
  );
}
