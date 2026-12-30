import { useEffect, useState } from 'react';
import { App as AntApp, Form, Input, Modal, Typography } from 'antd';
import { createCaseActivity } from '../api/cases.api';
import { getErrorMessage } from '../api/client';
import type { CreateCaseActivityInput } from '../types/cases';

interface CreateCaseActivityModalProps {
  open: boolean;
  caseId: string;
  caseCode: string;
  onCancel: () => void;
  onCreated: (activity: Awaited<ReturnType<typeof createCaseActivity>>) => void;
}

export default function CreateCaseActivityModal({
  open,
  caseId,
  caseCode,
  onCancel,
  onCreated,
}: CreateCaseActivityModalProps) {
  const [form] = Form.useForm<CreateCaseActivityInput>();
  const [saving, setSaving] = useState(false);
  const { message } = AntApp.useApp();

  useEffect(() => {
    if (!open) form.resetFields();
  }, [form, open]);

  const handleSubmit = async (values: CreateCaseActivityInput) => {
    setSaving(true);
    try {
      const activity = await createCaseActivity(caseId, { content: values.content.trim() });
      onCreated(activity);
      message.success('Đã ghi nhận diễn biến hồ sơ.');
      onCancel();
    } catch (error: unknown) {
      message.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`Ghi nhận diễn biến hồ sơ ${caseCode}`}
      open={open}
      onCancel={onCancel}
      onOk={() => form.submit()}
      okText="Lưu diễn biến"
      cancelText="Hủy"
      confirmLoading={saving}
      destroyOnHidden
      className="create-activity-modal"
    >
      <Typography.Paragraph type="secondary">
        Diễn biến sau khi lưu sẽ được thêm vào lịch sử hồ sơ và không thể chỉnh sửa hoặc xóa.
      </Typography.Paragraph>
      <Form
        form={form}
        layout="vertical"
        preserve={false}
        onFinish={handleSubmit}
        requiredMark={false}
      >
        <Form.Item
          name="content"
          label="Nội dung diễn biến"
          rules={[
            { required: true, whitespace: true, message: 'Vui lòng nhập nội dung diễn biến.' },
            { max: 2000, message: 'Nội dung tối đa 2000 ký tự.' },
          ]}
        >
          <Input.TextArea
            rows={5}
            maxLength={2000}
            showCount
            placeholder="Mô tả công việc hoặc thông tin vừa ghi nhận"
            autoSize={{ minRows: 4, maxRows: 8 }}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
