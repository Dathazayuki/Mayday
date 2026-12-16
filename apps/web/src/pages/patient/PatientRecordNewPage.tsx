import {
  EMPTY_SELF_REPORT,
  RECORD_TYPE_LOCKED_NOTE,
  SELF_REPORT_TYPE_OPTIONS,
  type RecordType,
} from '@drmayday/shared';
import { Button, Form, Select, Space } from 'antd';
import { useNavigate } from 'react-router';
import { type ClinicalFormValues } from '../../clinical/clinical-form';
import { useCreateMedicalRecord } from '../../clinical/medical-records-api';
import { recordChanges, selfReportBlock } from '../../clinical/record-blocks';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';
import { ClinicalFieldset } from '../clinical/records/ClinicalFieldset';

export function PatientRecordNewPage() {
  const navigate = useNavigate();
  const [form] = Form.useForm<ClinicalFormValues & { record_type: RecordType }>();
  const recordType = Form.useWatch('record_type', form);
  const create = useCreateMedicalRecord();
  const blocks = recordType
    ? [selfReportBlock({ record_type: recordType, self_report: EMPTY_SELF_REPORT })]
    : [];

  async function submit(values: ClinicalFormValues & { record_type: RecordType }) {
    const block = selfReportBlock({
      record_type: values.record_type,
      self_report: EMPTY_SELF_REPORT,
    });
    try {
      const record = await create.mutateAsync({
        record_type: values.record_type,
        ...recordChanges([block], values),
      });
      navigate(`/medical-records/${record.medical_record_id}`, { replace: true });
    } catch {
      // Form giữ nguyên dữ liệu để bệnh nhân có thể sửa hoặc gửi lại.
    }
  }

  return (
    <Page title="Tạo bệnh án mới" back={{ to: '/medical-records', label: 'Bệnh án' }}>
      <Panel>
        <QueryErrorAlert error={create.error} />
        <Form
          form={form}
          name="patient-record-new"
          layout="vertical"
          preserve={false}
          disabled={create.isPending}
          onFinish={submit}
        >
          <Form.Item
            name="record_type"
            label="Loại bệnh án"
            extra={RECORD_TYPE_LOCKED_NOTE}
            rules={[{ required: true, message: 'Vui lòng chọn loại bệnh án' }]}
          >
            <Select options={[...SELF_REPORT_TYPE_OPTIONS]} virtual={false} />
          </Form.Item>
          <ClinicalFieldset blocks={blocks} />
          <Space>
            <Button htmlType="submit" type="primary" loading={create.isPending}>
              Gửi bệnh án
            </Button>
            <Button onClick={() => navigate('/medical-records')} disabled={create.isPending}>
              Huỷ
            </Button>
          </Space>
        </Form>
      </Panel>
    </Page>
  );
}
