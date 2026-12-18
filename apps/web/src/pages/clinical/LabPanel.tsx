import { ExperimentOutlined } from '@ant-design/icons';
import {
  LAB_REQUEST_STATUS_LABELS,
  type LabRequestStatus,
  type LabResultRequestData,
  type MedicalRecordData,
} from '@drmayday/shared';
import { Button, Form, Input, Modal, Space, Typography } from 'antd';
import { useState } from 'react';
import { useCreateLabRequest, useLabResults, useSubmitLabResult } from '../../clinical/labs-api';
import { buildLabRequest, type LabRequestFormValues } from '../../clinical/request-builders';
import { canExamine } from '../../clinical/record-state';
import { ItemList } from '../../components/ItemList';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { useRunAction } from '../../components/crud/use-run-action';
import { Panel } from '../../layout/Panel';
import { StatusBadge, type StatusTone } from '../../theme/StatusBadge';
import { formatDateTime } from '../../lib/format-date';
import { ItemsFormModal, type ItemField } from './ItemsFormModal';

const FIELDS: ItemField[] = [
  { name: 'test_name', label: 'Tên xét nghiệm', required: true },
  { name: 'description', label: 'Mô tả' },
];

const LAB_STATUS_TONES: Record<LabRequestStatus, StatusTone> = {
  pending: 'amber',
  in_progress: 'primary',
  completed: 'green',
};

type LabItem = LabResultRequestData['items'][number];

function LabRequestItem({
  request,
  canEditResult,
  onEditResult,
}: {
  request: LabResultRequestData;
  canEditResult: boolean;
  onEditResult: (item: LabItem) => void;
}) {
  return (
    <>
      <Space orientation="vertical" size={4} style={{ width: '100%' }}>
        <Space>
          <StatusBadge tone={LAB_STATUS_TONES[request.status] ?? 'neutral'}>
            {LAB_REQUEST_STATUS_LABELS[request.status] ?? request.status}
          </StatusBadge>
          <span>{formatDateTime(request.created_at)}</span>
          {request.note && <Typography.Text type="secondary">{request.note}</Typography.Text>}
        </Space>
        <ul style={{ margin: 0, paddingLeft: 20 }}>
          {request.items.map((item) => (
            <li key={item.id}>
              <span>
                {item.test_name}: {item.result_value ?? 'Chưa có kết quả'}
                {item.result_note && ` (${item.result_note})`}
              </span>
              {canEditResult && (
                <Button
                  type="link"
                  size="small"
                  onClick={() => onEditResult(item)}
                  style={{ paddingInline: 6 }}
                >
                  {item.result_value ? 'Sửa kết quả' : 'Nhập kết quả'}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Space>
    </>
  );
}

/** Xét nghiệm của bệnh án: chỉ định (khi đang khám) và các phiếu cùng kết quả. */
export function LabPanel({
  record,
  readOnly = false,
}: {
  record: MedicalRecordData;
  readOnly?: boolean;
}) {
  const recordId = record.medical_record_id;
  const [open, setOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<LabItem | null>(null);
  const [resultForm] = Form.useForm<{ result_value: string; result_note?: string }>();
  const labs = useLabResults(recordId);
  const create = useCreateLabRequest();
  const submitResult = useSubmitLabResult();
  const run = useRunAction();
  const editable = !readOnly && canExamine(record);

  async function handleSubmit(values: LabRequestFormValues) {
    const ok = await run(
      () => create.mutateAsync(buildLabRequest(recordId, values)),
      'Đã chỉ định xét nghiệm',
    );
    if (ok) setOpen(false);
  }

  function openResultModal(item: LabItem) {
    setEditingItem(item);
    resultForm.setFieldsValue({
      result_value: item.result_value ?? '',
      result_note: item.result_note ?? '',
    });
  }

  async function handleSaveResult(values: { result_value: string; result_note?: string }) {
    if (!editingItem) return;
    const ok = await run(
      () =>
        submitResult.mutateAsync({
          itemId: editingItem.id,
          result_value: values.result_value.trim(),
          result_note: values.result_note?.trim() || undefined,
        }),
      'Đã lưu kết quả xét nghiệm',
    );
    if (ok) {
      setEditingItem(null);
      resultForm.resetFields();
    }
  }

  return (
    <Panel
      title="Xét nghiệm"
      icon={<ExperimentOutlined />}
      extra={
        editable && (
          <Button type="primary" onClick={() => setOpen(true)}>
            Chỉ định xét nghiệm
          </Button>
        )
      }
    >
      <QueryErrorAlert error={labs.error} />
      <ItemList
        loading={labs.isPending}
        items={labs.data ?? []}
        rowKey={(request) => request.id}
        emptyText="Chưa có chỉ định xét nghiệm"
        renderItem={(request) => (
          <LabRequestItem
            request={request}
            canEditResult={editable}
            onEditResult={openResultModal}
          />
        )}
      />
      <ItemsFormModal<LabRequestFormValues>
        title="Chỉ định xét nghiệm"
        formName="lab-request"
        fields={FIELDS}
        open={open}
        saving={create.isPending}
        onClose={() => setOpen(false)}
        onSubmit={(values) => void handleSubmit(values)}
      />
      <Modal
        title={editingItem ? `Kết quả: ${editingItem.test_name}` : 'Nhập kết quả xét nghiệm'}
        open={editingItem !== null}
        confirmLoading={submitResult.isPending}
        onCancel={() => setEditingItem(null)}
        onOk={() => resultForm.submit()}
        okText="Lưu kết quả"
        cancelText="Huỷ"
        destroyOnHidden
      >
        <Form
          form={resultForm}
          layout="vertical"
          onFinish={(values) => void handleSaveResult(values)}
        >
          <Form.Item
            label="Giá trị kết quả"
            name="result_value"
            rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập giá trị kết quả' }]}
          >
            <Input placeholder="VD: IgE = 180 IU/mL" />
          </Form.Item>
          <Form.Item label="Ghi chú kết luận" name="result_note">
            <Input.TextArea rows={2} placeholder="Nhận xét của bác sĩ (không bắt buộc)" />
          </Form.Item>
        </Form>
      </Modal>
    </Panel>
  );
}
