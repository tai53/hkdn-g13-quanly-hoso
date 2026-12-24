import { useMemo, useState } from 'react';
import { Alert, Button, DatePicker, Form, Input, Modal, Select } from 'antd';
import type { Dayjs } from 'dayjs';
import { createCase } from '../api/cases.api';
import { getErrorMessage } from '../api/client';
import type { CreateCaseInput, CreatedCase } from '../types/cases';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AssigneeOption {
  value: string;
  label: string;
}

interface CreateCaseModalProps {
  open: boolean;
  assigneeOptions: AssigneeOption[];
  onCancel: () => void;
  onCreated: (created: CreatedCase) => void;
}

interface CreateCaseFormValues {
  title: string;
  occurred_at?: Dayjs;
  location: string;
  assignee_id?: string;
  summary?: string;
}

const renderRequiredMark = (label: React.ReactNode, { required }: { required: boolean }) => (
  <>
    {label}
    {required && <span style={{ color: 'var(--color-error)', marginInlineStart: 4 }}>*</span>}
  </>
);

export default function CreateCaseModal({
  open,
  assigneeOptions,
  onCancel,
  onCreated,
}: CreateCaseModalProps) {
  const [form] = Form.useForm<CreateCaseFormValues>();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [assigneeSearch, setAssigneeSearch] = useState('');

  const mergedAssigneeOptions = useMemo(() => {
    const trimmed = assigneeSearch.trim();
    if (UUID_REGEX.test(trimmed) && !assigneeOptions.some((opt) => opt.value === trimmed)) {
      return [{ value: trimmed, label: `Chỉ định UUID: ${trimmed}` }, ...assigneeOptions];
    }
    return assigneeOptions;
  }, [assigneeOptions, assigneeSearch]);

  const handleClose = () => {
    if (submitting) return;
    form.resetFields();
    setSubmitError('');
    setAssigneeSearch('');
    onCancel();
  };

  const handleSubmit = async (values: CreateCaseFormValues) => {
    setSubmitting(true);
    setSubmitError('');
    try {
      const payload: CreateCaseInput = {
        title: values.title.trim(),
        location: values.location.trim(),
      };
      if (values.occurred_at) {
        payload.occurred_at = values.occurred_at.second(0).millisecond(0).toISOString();
      }
      if (values.assignee_id) {
        payload.assignee_id = values.assignee_id;
      }
      if (values.summary?.trim()) {
        payload.summary = values.summary.trim();
      }

      const created = await createCase(payload);
      form.resetFields();
      setAssigneeSearch('');
      onCreated(created);
    } catch (error: unknown) {
      setSubmitError(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      className="create-case-modal"
      title="Tạo hồ sơ vụ việc mới"
      open={open}
      onCancel={handleClose}
      footer={null}
      width={720}
      centered
      destroyOnHidden
    >
      <Form<CreateCaseFormValues>
        form={form}
        layout="vertical"
        requiredMark={renderRequiredMark}
        onFinish={(values) => void handleSubmit(values)}
        onValuesChange={() => setSubmitError('')}
      >
        {submitError && (
          <Alert
            className="create-case-error"
            type="error"
            message={submitError}
            showIcon
            role="alert"
          />
        )}

        <section className="create-case-section">
          <div className="create-case-section-bar">Thông tin chung</div>
          <Form.Item
            name="title"
            label="Tiêu đề hồ sơ"
            rules={[
              { required: true, whitespace: true, message: 'Vui lòng nhập tiêu đề hồ sơ' },
              { max: 255, message: 'Tiêu đề hồ sơ tối đa 255 ký tự' },
            ]}
          >
            <Input placeholder="Nhập tiêu đề vụ việc..." maxLength={255} />
          </Form.Item>
        </section>

        <section className="create-case-section">
          <div className="create-case-section-bar">Thông tin xảy ra vụ việc</div>
          <div className="create-case-row-three">
            <Form.Item name="occurred_at" label="Thời điểm xảy ra">
              <DatePicker
                className="cases-filter-control"
                showTime={{ format: 'HH:mm' }}
                format="DD/MM/YYYY HH:mm"
                placeholder="dd/mm/yyyy HH:mm"
              />
            </Form.Item>

            <Form.Item
              name="location"
              label="Địa điểm xảy ra"
              rules={[
                { required: true, whitespace: true, message: 'Vui lòng nhập địa điểm xảy ra' },
                { max: 255, message: 'Địa điểm tối đa 255 ký tự' },
              ]}
            >
              <Input placeholder="Nhập địa điểm cụ thể..." maxLength={255} />
            </Form.Item>

            <Form.Item name="assignee_id" label="Người phụ trách">
              <Select<string>
                allowClear
                showSearch
                optionFilterProp="label"
                placeholder="Chưa phân công"
                options={mergedAssigneeOptions}
                onSearch={setAssigneeSearch}
                onChange={() => setAssigneeSearch('')}
                notFoundContent="Chưa có người phụ trách (có thể nhập UUID)"
              />
            </Form.Item>
          </div>
        </section>

        <section className="create-case-section">
          <div className="create-case-section-bar">Nội dung vụ việc</div>
          <Form.Item
            name="summary"
            label="Tóm tắt nội dung vụ việc"
            className="create-case-summary-item"
            rules={[{ max: 1000, message: 'Tóm tắt nội dung tối đa 1000 ký tự' }]}
          >
            <Input.TextArea
              rows={4}
              showCount
              maxLength={1000}
              placeholder="Mô tả ngắn gọn diễn biến, nội dung chính của vụ việc..."
            />
          </Form.Item>
        </section>

        <div className="create-case-footer">
          <Button
            className="create-case-cancel-btn"
            onClick={handleClose}
            disabled={submitting}
          >
            Hủy bỏ
          </Button>
          <Button
            type="primary"
            htmlType="submit"
            className="create-case-submit-btn"
            loading={submitting}
          >
            Lưu & Tạo hồ sơ
          </Button>
        </div>
      </Form>
    </Modal>
  );
}
