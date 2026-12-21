import { RECORD_TYPE_LABELS, type MedicalRecordData } from '@drmayday/shared';
import { Button, Descriptions, Popconfirm, Skeleton, Typography } from 'antd';
import { Link, useParams } from 'react-router';
import { useMyLesionEpisodes } from '../../clinical/lesions-api';
import {
  useCancelMedicalRecord,
  useMedicalRecord,
  useUpdateMedicalRecord,
} from '../../clinical/medical-records-api';
import { recordChanges, selfReportBlock } from '../../clinical/record-blocks';
import { MedicalRecordStatusTag } from '../../clinical/status';
import { ItemList } from '../../components/ItemList';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';
import { EMPTY_VALUE, firstVisitText, formatDate } from '../../lib/format-date';
import { LabPanel } from '../clinical/LabPanel';
import { PrescriptionPanel } from '../clinical/PrescriptionPanel';
import { ClinicalPanel } from '../clinical/records/ClinicalPanel';
import { VisitsPanel } from '../clinical/records/VisitsPanel';
import { NotFoundPage } from '../NotFoundPage';
import { recordIdFromPath } from './patient-session';
import './patient-records.css';

function RecordLesions({ id }: { id: number }) {
  const lesions = useMyLesionEpisodes(id);
  return (
    <Panel title="Tổn thương da" extra={<Link to="/lesions">Nhật ký tổn thương</Link>}>
      <QueryErrorAlert error={lesions.error} />
      {lesions.isError && <Button onClick={() => void lesions.refetch()}>Thử lại</Button>}
      {(lesions.isPending || lesions.data) && (
        <ItemList
          items={lesions.data ?? []}
          loading={lesions.isPending}
          rowKey={(episode) => episode.episode_id}
          emptyText="Bệnh án chưa có đợt tổn thương"
          renderItem={(episode) => (
            <Link to={`/lesions/${encodeURIComponent(episode.episode_id)}`}>{episode.name}</Link>
          )}
        />
      )}
    </Panel>
  );
}

function PatientRecordContent({ record }: { record: MedicalRecordData }) {
  const update = useUpdateMedicalRecord();
  const cancel = useCancelMedicalRecord();
  const id = record.medical_record_id;
  const canEdit = record.allowed_actions.includes('edit');

  return (
    <>
      <Panel title="Thông tin bệnh án">
        <QueryErrorAlert error={cancel.error} />
        <Descriptions size="small" column={{ xs: 1, sm: 2 }}>
          <Descriptions.Item label="Loại bệnh án">
            {RECORD_TYPE_LABELS[record.record_type]}
          </Descriptions.Item>
          <Descriptions.Item label="Trạng thái">
            <MedicalRecordStatusTag status={record.status} />
          </Descriptions.Item>
          <Descriptions.Item label="Bác sĩ phụ trách">
            {record.assigned_doctor_name ?? EMPTY_VALUE}
          </Descriptions.Item>
          <Descriptions.Item label="Lần khám đầu tiên">
            {firstVisitText(record.first_visit_at)}
          </Descriptions.Item>
          {record.next_appointment_date && (
            <Descriptions.Item label="Hẹn tái khám">
              {formatDate(record.next_appointment_date)}
            </Descriptions.Item>
          )}
        </Descriptions>
        <nav className="dm-patient-jump" aria-label="Nội dung bệnh án">
          <a href="#self-report">Thông tin đã khai</a>
          <a href="#visits">Các lần khám</a>
          <a href="#prescriptions">Đơn thuốc</a>
          <a href="#labs">Xét nghiệm</a>
          <a href="#record-lesions">Tổn thương da</a>
        </nav>
        {record.allowed_actions.includes('cancel') && (
          <Popconfirm
            title="Huỷ bệnh án?"
            description="Bệnh án đã huỷ không thể khôi phục."
            okText="Huỷ bệnh án"
            cancelText="Quay lại"
            okButtonProps={{ danger: true }}
            onConfirm={() => cancel.mutateAsync(id).catch(() => undefined)}
          >
            <Button danger loading={cancel.isPending} style={{ marginTop: 12 }}>
              Huỷ bệnh án
            </Button>
          </Popconfirm>
        )}
      </Panel>
      {record.instructions && (
        <Panel title="Dặn dò của bác sĩ">
          <Typography.Paragraph
            style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginBottom: 0 }}
          >
            {record.instructions}
          </Typography.Paragraph>
        </Panel>
      )}
      <div className="dm-patient-section" id="self-report" tabIndex={-1}>
        <ClinicalPanel
          title="Thông tin bạn đã khai"
          note={
            record.assigned_doctor_id !== null
              ? 'Bác sĩ đã tiếp nhận, thông tin chỉ xem.'
              : undefined
          }
          formName="patient-self-report"
          blocks={[selfReportBlock(record)]}
          editable={canEdit}
          toChanges={recordChanges}
          onSave={(body) => update.mutateAsync({ id, body })}
        />
      </div>
      <VisitsPanel record={record} readOnly />
      <div className="dm-patient-section" id="prescriptions" tabIndex={-1}>
        <PrescriptionPanel record={record} readOnly />
      </div>
      <div className="dm-patient-section" id="labs" tabIndex={-1}>
        <LabPanel record={record} readOnly />
      </div>
      <div className="dm-patient-section" id="record-lesions" tabIndex={-1}>
        <RecordLesions id={id} />
      </div>
    </>
  );
}

export function PatientRecordDetailPage() {
  const { id } = useParams();
  const recordId = recordIdFromPath(id);
  const record = useMedicalRecord(recordId);
  if (!recordId) return <NotFoundPage />;
  return (
    <Page title={`Bệnh án #${recordId}`} back={{ to: '/medical-records', label: 'Bệnh án' }}>
      {record.isPending && (
        <Panel>
          <Skeleton active />
        </Panel>
      )}
      <QueryErrorAlert error={record.error} />
      {record.isError && (
        <div>
          <Button onClick={() => void record.refetch()}>Thử lại</Button>
        </div>
      )}
      {record.data && <PatientRecordContent key={recordId} record={record.data} />}
    </Page>
  );
}
