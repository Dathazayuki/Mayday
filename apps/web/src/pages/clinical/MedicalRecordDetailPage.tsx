import {
  CalendarOutlined,
  ExperimentOutlined,
  FormOutlined,
  HistoryOutlined,
  IdcardOutlined,
  LineChartOutlined,
  MedicineBoxOutlined,
  MessageOutlined,
  NumberOutlined,
  PictureOutlined,
  ScheduleOutlined,
  SolutionOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { describeError, RECORD_TYPE_LABELS, type MedicalRecordData } from '@drmayday/shared';
import { Alert, Skeleton, Space } from 'antd';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useMedicalRecord, usePatientHistory } from '../../clinical/medical-records-api';
import { RecordTypeBadge } from '../../clinical/record-type';
import { MedicalRecordStatusTag } from '../../clinical/status';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { ItemList } from '../../components/ItemList';
import { SectionNav, type NavSection } from '../../components/SectionNav';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';
import { EMPTY_VALUE, firstVisitText, formatDate, formatDateTime } from '../../lib/format-date';
import { ToneIcon } from '../../theme/ToneIcon';
import { LabPanel } from './LabPanel';
import { LesionPanel } from './LesionPanel';
import { PrescriptionPanel } from './PrescriptionPanel';
import { Uas7Panel } from './Uas7Panel';
import { AddVisitModal } from './records/AddVisitModal';
import { CaseFieldsPanel } from './records/CaseFieldsPanel';
import { RecordActions } from './records/RecordActions';
import { SelfReportPanel } from './records/SelfReportPanel';
import { useTransitions } from './records/TransitionModals';
import { VisitsPanel } from './records/VisitsPanel';

const BACK = { to: '/medical-records', label: 'Bệnh án' };

/** Các phần của màn chi tiết cho thanh mục lục; "Hồ sơ" (gồm bệnh án cấp/mạn) chỉ có ở dạng của nhân viên. */
const SECTIONS = {
  selfReport: { id: 'tu-khai', label: 'Tự khai', icon: <FormOutlined /> },
  caseFields: { id: 'ho-so', label: 'Hồ sơ & bệnh án', icon: <IdcardOutlined /> },
  visits: { id: 'phien-kham', label: 'Phiên khám', icon: <CalendarOutlined /> },
  prescriptions: { id: 'don-thuoc', label: 'Đơn thuốc', icon: <MedicineBoxOutlined /> },
  labs: { id: 'xet-nghiem', label: 'Xét nghiệm', icon: <ExperimentOutlined /> },
  uas7: { id: 'uas7', label: 'UAS7', icon: <LineChartOutlined /> },
  lesions: { id: 'ton-thuong', label: 'Tổn thương da', icon: <PictureOutlined /> },
  history: { id: 'lich-su', label: 'Lịch sử', icon: <HistoryOutlined /> },
} satisfies Record<string, NavSection>;

/** Mốc cuộn của một phần (thanh mục lục cuộn tới đây). */
function Section({ section, children }: { section: NavSection; children: ReactNode }) {
  return (
    <div id={section.id} className="dm-section">
      {children}
    </div>
  );
}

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

/** Panel "Tóm tắt" (spec B, mục 8.7): trường suy ra của hồ sơ (mục 3.8), mỗi trường một ô có icon. */
function SummaryPanel({ record }: { record: MedicalRecordData }) {
  const items: { label: string; icon: ReactNode; value: ReactNode; wide?: boolean }[] = [
    {
      label: 'Bác sĩ phụ trách',
      icon: <UserOutlined />,
      value: record.assigned_doctor_name ?? EMPTY_VALUE,
    },
    {
      label: 'Khám lần đầu',
      icon: <CalendarOutlined />,
      value: firstVisitText(record.first_visit_at),
    },
    {
      label: 'Số phiên khám',
      icon: <NumberOutlined />,
      value: <span className="num">{record.visit_count}</span>,
    },
    {
      label: 'Lần khám gần nhất',
      icon: <HistoryOutlined />,
      value: record.last_visit_date ? formatDate(record.last_visit_date) : EMPTY_VALUE,
    },
    {
      label: 'Hẹn tái khám',
      icon: <ScheduleOutlined />,
      value: record.next_appointment_date ? formatDate(record.next_appointment_date) : EMPTY_VALUE,
    },
    {
      label: 'Dặn dò gần nhất',
      icon: <MessageOutlined />,
      value: record.instructions ?? EMPTY_VALUE,
      wide: true,
    },
  ];
  return (
    <Panel title="Tóm tắt" icon={<SolutionOutlined />}>
      <div className="dm-facts">
        {items.map((item) => (
          <div key={item.label} className={item.wide ? 'dm-fact dm-fact--wide' : 'dm-fact'}>
            <ToneIcon size="sm" tone="neutral">
              {item.icon}
            </ToneIcon>
            <div className="dm-fact__text">
              <div className="dm-fact__label">{item.label}</div>
              <div className="dm-fact__value">{item.value}</div>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function HistoryPanel({ patientId }: { patientId: number }) {
  const { data, error, isPending } = usePatientHistory(patientId);
  return (
    <Panel title="Lịch sử bệnh án của bệnh nhân" icon={<HistoryOutlined />}>
      <QueryErrorAlert error={error} />
      <ItemList
        loading={isPending}
        items={data ?? []}
        rowKey={(item) => item.medical_record_id}
        emptyText="Chưa có bệnh án nào"
        renderItem={(item) => (
          <Link className="dm-history" to={`/medical-records/${item.medical_record_id}`}>
            <span className="dm-history__head">
              <span className="num dm-code">#{item.medical_record_id}</span>
              <span className="dm-history__type">{RECORD_TYPE_LABELS[item.record_type]}</span>
              <MedicalRecordStatusTag status={item.status} />
              <span className="dm-history__date">
                {firstVisitText(
                  item.first_visit_at,
                  (iso) => `Khám lần đầu ${formatDateTime(iso)}`,
                )}
              </span>
            </span>
            {item.instructions && <span className="dm-history__note">{item.instructions}</span>}
          </Link>
        )}
      />
    </Panel>
  );
}

/**
 * Màn chi tiết bệnh án (spec B, mục 8.7; giao diện đợt 2): thao tác theo `allowed_actions` (hộp xác nhận
 * dùng chung của bảng cột), "Tóm tắt", thanh mục lục dính, rồi "Bệnh nhân tự khai", "Hồ sơ" và bệnh án
 * cấp/mạn (form có kiểu dựng từ bộ mô tả, D-B13; chỉ ở dạng của nhân viên), "Phiên khám", đơn thuốc, xét
 * nghiệm, UAS7, tổn thương da, lịch sử bệnh án của bệnh nhân.
 */
export function MedicalRecordDetailPage() {
  const id = Number(useParams().id);
  const { data, error, isPending } = useMedicalRecord(id);
  const transitions = useTransitions();
  const [addingVisit, setAddingVisit] = useState(false);

  const title = `Bệnh án #${id}`;
  if (error) {
    return (
      <Page title={title} back={BACK}>
        <Alert type="error" showIcon title={describeError(error)} />
      </Page>
    );
  }
  if (isPending) {
    return (
      <Page title={title} back={BACK}>
        <Skeleton active />
      </Page>
    );
  }
  const sections: NavSection[] = [
    SECTIONS.selfReport,
    ...(data.details ? [SECTIONS.caseFields] : []),
    SECTIONS.visits,
    SECTIONS.prescriptions,
    SECTIONS.labs,
    SECTIONS.uas7,
    SECTIONS.lesions,
    SECTIONS.history,
  ];
  return (
    <Page
      title={title}
      subtitle={<RecordSubtitle record={data} />}
      back={BACK}
      actions={
        <RecordActions
          record={data}
          transitions={transitions}
          onAddVisit={() => setAddingVisit(true)}
        />
      }
    >
      <SummaryPanel record={data} />
      <SectionNav sections={sections} label="Mục lục bệnh án" />
      <Section section={SECTIONS.selfReport}>
        <SelfReportPanel record={data} />
      </Section>
      {data.details && (
        <Section section={SECTIONS.caseFields}>
          <CaseFieldsPanel record={data} details={data.details} />
        </Section>
      )}
      <Section section={SECTIONS.visits}>
        <VisitsPanel record={data} onAddVisit={() => setAddingVisit(true)} />
      </Section>
      <Section section={SECTIONS.prescriptions}>
        <PrescriptionPanel record={data} />
      </Section>
      <Section section={SECTIONS.labs}>
        <LabPanel record={data} />
      </Section>
      <Section section={SECTIONS.uas7}>
        <Uas7Panel patientId={data.patient_id} />
      </Section>
      <Section section={SECTIONS.lesions}>
        <LesionPanel medicalRecordId={data.medical_record_id} />
      </Section>
      <Section section={SECTIONS.history}>
        <HistoryPanel patientId={data.patient_id} />
      </Section>
      {transitions.modals}
      <AddVisitModal recordId={id} open={addingVisit} onClose={() => setAddingVisit(false)} />
    </Page>
  );
}
