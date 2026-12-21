import {
  CalendarOutlined,
  BarChartOutlined,
  ExperimentOutlined,
  FileTextOutlined,
  FormOutlined,
  PictureOutlined,
  HistoryOutlined,
  LineChartOutlined,
  MedicineBoxOutlined,
  ProfileOutlined,
} from '@ant-design/icons';
import { describeError, RECORD_TYPE_LABELS, type MedicalRecordData } from '@drmayday/shared';
import { Alert, Skeleton, Space } from 'antd';
import { useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useMedicalRecord, usePatientHistory } from '../../clinical/medical-records-api';
import { RecordTypeBadge } from '../../clinical/record-type';
import { MedicalRecordStatusTag } from '../../clinical/status';
import { CompactText } from '../../components/crud/CompactText';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { ItemList } from '../../components/ItemList';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';
import { EMPTY_VALUE, firstVisitText, formatDate, formatDateTime } from '../../lib/format-date';
import { DetailFields } from './DetailFields';
import { LabPanel } from './LabPanel';
import { PrescriptionPanel } from './PrescriptionPanel';
import { AddVisitModal } from './records/AddVisitModal';
import { LesionPanel } from './LesionPanel';
import { CaseFieldsPanel } from './records/CaseFieldsPanel';
import { RecordActions } from './records/RecordActions';
import { RecordSections, type RecordSection } from './records/RecordSections';
import { SelfReportPanel } from './records/SelfReportPanel';
import { useTransitions } from './records/TransitionModals';
import { VisitsPanel, type VisitNavigation } from './records/VisitsPanel';
import { Aas7DiaryPanel } from './Aas7DiaryPanel';
import { Aas7Panel, Aas7Summary } from './Aas7Panel';
import { Uas7Panel } from './Uas7Panel';

const BACK = { to: '/medical-records', label: 'Bệnh án' };

/** Phụ đề: họ tên (link tới trang bệnh nhân) · loại · trạng thái (spec B, mục 8.7). */
function RecordSubtitle({ record }: { record: MedicalRecordData }) {
  return (
    <Space size={8} wrap>
      <Link to={`/patients/${record.patient_id}`}>{record.patient_name}</Link>
      <RecordTypeBadge type={record.record_type} />
      <MedicalRecordStatusTag status={record.status} />
    </Space>
  );
}

/** Panel "Tóm tắt" (spec B, mục 8.7): trường suy ra của hồ sơ (mục 3.8). */
function SummaryPanel({ record }: { record: MedicalRecordData }) {
  const items = [
    { label: 'Bác sĩ phụ trách', value: record.assigned_doctor_name ?? EMPTY_VALUE },
    { label: 'Khám lần đầu', value: firstVisitText(record.first_visit_at) },
    { label: 'Số phiên khám', value: <span className="num">{record.visit_count}</span> },
    {
      label: 'Lần khám gần nhất',
      value: record.last_visit_date ? formatDate(record.last_visit_date) : EMPTY_VALUE,
    },
    {
      label: 'Hẹn tái khám',
      value: record.next_appointment_date ? formatDate(record.next_appointment_date) : EMPTY_VALUE,
    },
    { label: 'Dặn dò gần nhất', value: record.instructions ?? EMPTY_VALUE, wide: true },
  ];
  return (
    <Panel
      title="Tóm tắt"
      extra={
        record.record_type === 'MAN' && record.details ? (
          <Aas7Summary recordId={record.medical_record_id} />
        ) : null
      }
    >
      <DetailFields items={items} className="dm-record-summary" />
    </Panel>
  );
}

function HistoryPanel({ record }: { record: MedicalRecordData }) {
  const { data, error, isPending } = usePatientHistory(record.patient_id);
  return (
    <Panel title="Lịch sử bệnh án của bệnh nhân">
      <QueryErrorAlert error={error} />
      <ItemList
        loading={isPending}
        items={data ?? []}
        rowKey={(item) => item.medical_record_id}
        emptyText="Chưa có bệnh án nào"
        renderItem={(item) => (
          <div className="dm-record-history">
            <Space wrap>
              {item.medical_record_id === record.medical_record_id ? (
                <span className="num">#{item.medical_record_id} (đang xem)</span>
              ) : (
                <Link
                  className="num"
                  to={`/medical-records/${item.medical_record_id}`}
                  state={{ fromPatientRecords: record.patient_id }}
                >
                  #{item.medical_record_id}
                </Link>
              )}
              <span>{RECORD_TYPE_LABELS[item.record_type]}</span>
              <MedicalRecordStatusTag status={item.status} />
              <span>
                {firstVisitText(
                  item.first_visit_at,
                  (iso) => `Khám lần đầu ${formatDateTime(iso)}`,
                )}
              </span>
            </Space>
            {item.instructions && (
              <p>
                <CompactText value={item.instructions} />
              </p>
            )}
          </div>
        )}
      />
    </Panel>
  );
}

/** Màn bệnh án của nhân viên. Màn dành cho bệnh nhân do AccountRoute chọn riêng. */
export function MedicalRecordDetailPage() {
  const id = Number(useParams().id);
  const { state } = useLocation();
  const { data, error, isPending } = useMedicalRecord(id);
  const transitions = useTransitions();
  const [addingVisit, setAddingVisit] = useState(false);
  const visits = useRef<VisitNavigation>(null);

  const title = `Bệnh án #${id}`;
  const back =
    data && state?.fromPatientRecords === data.patient_id
      ? { to: `/patients/${data.patient_id}?tab=records`, label: 'Bệnh án bệnh nhân' }
      : BACK;
  if (error) {
    return (
      <Page title={title} back={back}>
        <Alert type="error" showIcon title={describeError(error)} />
      </Page>
    );
  }
  if (isPending) {
    return (
      <Page title={title} back={back}>
        <Skeleton active />
      </Page>
    );
  }
  const sections: RecordSection[] = [
    {
      id: 'record-summary',
      label: 'Tổng quan',
      shortLabel: 'Tổng quan',
      icon: <ProfileOutlined />,
      content: <SummaryPanel record={data} />,
    },
    {
      id: 'tu-khai',
      label: 'Thông tin tự khai',
      shortLabel: 'Tự khai',
      icon: <FormOutlined />,
      content: <SelfReportPanel record={data} />,
    },
  ];
  if (data.details) {
    sections.push({
      id: 'ho-so',
      label: 'Hồ sơ lâm sàng',
      shortLabel: 'Lâm sàng',
      icon: <FileTextOutlined />,
      content: <CaseFieldsPanel record={data} details={data.details} />,
    });
  }
  sections.push(
    {
      id: 'phien-kham',
      label: 'Các phiên khám',
      shortLabel: 'Khám',
      icon: <CalendarOutlined />,
      groupStart: true,
      content: <VisitsPanel ref={visits} record={data} onAddVisit={() => setAddingVisit(true)} />,
    },
    {
      id: 'don-thuoc',
      label: 'Điều trị thuốc',
      shortLabel: 'Thuốc',
      icon: <MedicineBoxOutlined />,
      content: <PrescriptionPanel record={data} />,
      deferred: true,
    },
    {
      id: 'xet-nghiem',
      label: 'Kết quả xét nghiệm',
      shortLabel: 'Kết quả',
      icon: <ExperimentOutlined />,
      content: <LabPanel record={data} />,
      deferred: true,
    },
    {
      id: 'uas7',
      label: 'Theo dõi UAS7',
      shortLabel: 'UAS7',
      icon: <LineChartOutlined />,
      content: <Uas7Panel patientId={data.patient_id} />,
      deferred: true,
    },
  );
  if (data.record_type === 'MAN' && data.details) {
    sections.push({
      id: 'record-aas7',
      label: 'Theo dõi AAS7',
      shortLabel: 'AAS7',
      icon: <BarChartOutlined />,
      content: <Aas7Panel recordId={id} openVisit={(visitId) => visits.current?.open(visitId)} />,
    });
  }
  sections.push({
    id: 'aas7-diary',
    label: 'Nhật ký AAS7',
    shortLabel: 'NK AAS7',
    icon: <BarChartOutlined />,
    content: <Aas7DiaryPanel patientId={data.patient_id} />,
    deferred: true,
  });
  sections.push(
    {
      id: 'ton-thuong',
      label: 'Ảnh tổn thương da',
      shortLabel: 'Tổn thương',
      icon: <PictureOutlined />,
      content: <LesionPanel medicalRecordId={data.medical_record_id} />,
      deferred: true,
    },
    {
      id: 'lich-su',
      label: 'Lịch sử bệnh án',
      shortLabel: 'Lịch sử',
      icon: <HistoryOutlined />,
      groupStart: true,
      content: <HistoryPanel record={data} />,
    },
  );
  return (
    <Page
      key={id}
      title={title}
      subtitle={<RecordSubtitle record={data} />}
      back={back}
      actions={
        <RecordActions
          record={data}
          transitions={transitions}
          onAddVisit={() => setAddingVisit(true)}
        />
      }
    >
      <RecordSections sections={sections} />
      {transitions.modals}
      <AddVisitModal
        canScoreAas7={
          data.details != null &&
          data.record_type === 'MAN' &&
          data.allowed_actions.includes('edit_visits')
        }
        recordId={id}
        open={addingVisit}
        onClose={() => setAddingVisit(false)}
      />
    </Page>
  );
}
