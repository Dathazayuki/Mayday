import { RECORD_TYPE_LABELS } from '@drmayday/shared';
import { Button, Space, Typography } from 'antd';
import { Link, useNavigate } from 'react-router';
import { usePatientHistory } from '../../clinical/medical-records-api';
import { MedicalRecordStatusTag } from '../../clinical/status';
import { ItemList } from '../../components/ItemList';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';
import { firstVisitText, formatDate } from '../../lib/format-date';
import { usePatientUserId } from './patient-session';

export function PatientRecordsPage() {
  const navigate = useNavigate();
  const history = usePatientHistory(usePatientUserId());
  return (
    <Page
      title="Bệnh án của tôi"
      actions={
        <Button type="primary" onClick={() => navigate('/medical-records/new')}>
          Tạo bệnh án mới
        </Button>
      }
    >
      <Panel>
        <QueryErrorAlert error={history.error} />
        {history.isError && <Button onClick={() => void history.refetch()}>Thử lại</Button>}
        {(history.isPending || history.data) && (
          <ItemList
            items={history.data ?? []}
            loading={history.isPending}
            rowKey={(record) => record.medical_record_id}
            emptyText="Bạn chưa có bệnh án nào"
            renderItem={(record) => (
              <>
                <Space orientation="vertical" size={0}>
                  <Link to={`/medical-records/${record.medical_record_id}`}>
                    Bệnh án #{record.medical_record_id}
                  </Link>
                  <Typography.Text type="secondary">
                    {RECORD_TYPE_LABELS[record.record_type]} ·{' '}
                    {record.last_visit_date
                      ? formatDate(record.last_visit_date)
                      : firstVisitText(record.first_visit_at)}
                  </Typography.Text>
                </Space>
                <MedicalRecordStatusTag status={record.status} />
              </>
            )}
          />
        )}
      </Panel>
    </Page>
  );
}
