import type {
  MedicalRecordHistoryItem,
  MedicalRecordStatus,
  PatientData,
  RecordType,
} from '@drmayday/shared';
import { FileTextOutlined, RightOutlined, UserOutlined } from '@ant-design/icons';
import { Button, Skeleton, Tabs } from 'antd';
import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { usePatientHistory } from '../../clinical/medical-records-api';
import { usePatient } from '../../clinical/patients-api';
import { RecordTypeBadge } from '../../clinical/record-type';
import { MedicalRecordStatusTag } from '../../clinical/status';
import { CompactText } from '../../components/crud/CompactText';
import { EntityTable } from '../../components/crud/EntityTable';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { useEntityModal } from '../../components/crud/use-entity-modal';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';
import { EMPTY_VALUE, firstVisitText, formatDate, formatInstantDate } from '../../lib/format-date';
import { genderLabel, patientFieldItems } from '../../profile/patient-field-items';
import { toFormValues, type ProfileFormValues } from '../../profile/profile-form';
import { DetailFields } from './DetailFields';
import { AccountBadge } from './patients/AccountBadge';
import { EditPatientModal } from './patients/EditPatientModal';
import { CreateRecordModal } from './records/CreateRecordModal';

const BACK = { to: '/patients', label: 'Bệnh nhân' };

/** Panel "Thông tin hành chính": mọi trường của PatientData. */
function AdministrativePanel({ patient }: { patient: PatientData }) {
  // Dùng thứ tự đã kiểm thử của patientFieldItems để giữ cùng cách định dạng với trang quản trị.
  const [
    year,
    job,
    ethnicity,
    hamlet,
    commune,
    city,
    insurance,
    expires,
    kin,
    kinPhone,
    firstVisit,
  ] = patientFieldItems(patient);
  const groups = [
    {
      title: 'Cá nhân',
      items: [
        { label: 'Họ và tên', value: patient.full_name },
        { label: 'Giới tính', value: genderLabel(patient.gender) },
        year,
        job,
        ethnicity,
      ],
    },
    {
      title: 'Địa chỉ liên hệ',
      items: [{ label: 'Số điện thoại', value: patient.phone }, hamlet, commune, city],
    },
    {
      title: 'Người thân và BHYT',
      items: [kin, kinPhone, insurance, expires],
    },
    {
      title: 'Tiếp nhận',
      items: [
        firstVisit,
        { label: 'Ngày tạo', value: formatInstantDate(patient.created_at) },
        { label: 'Tài khoản đăng nhập', value: <AccountBadge hasAccount={patient.has_account} /> },
      ],
    },
  ];
  return (
    <Panel title="Thông tin hành chính">
      <div className="dm-patient-groups">
        {groups.map(({ title, items }) => (
          <section key={title}>
            <h3 className="dm-clinical-group__title">{title}</h3>
            <DetailFields items={items} />
          </section>
        ))}
      </div>
    </Panel>
  );
}

interface RecordsPanelProps {
  patientId: number;
  selfView?: boolean;
}

/** Trên hồ sơ cá nhân chỉ cần truy vấn lịch sử, không tải dữ liệu của trang nhân viên. */
export function RecordsPanel(props: RecordsPanelProps) {
  const history = usePatientHistory(props.patientId);
  return <RecordsTable {...props} history={history} />;
}

/** Lịch sử bệnh án của bệnh nhân (medrec13). Bấm dòng để mở màn chi tiết. */
function RecordsTable({
  patientId,
  selfView = false,
  history: { data, error, isPending },
}: RecordsPanelProps & {
  history: ReturnType<typeof usePatientHistory>;
}) {
  const navigate = useNavigate();
  return (
    <Panel title="Lịch sử bệnh án" id="patient-records" tabIndex={-1} flush>
      <QueryErrorAlert error={error} />
      <EntityTable<MedicalRecordHistoryItem>
        rowKey="medical_record_id"
        data={data}
        loading={isPending}
        pagination={{ pageSize: 10, hideOnSinglePage: true, showSizeChanger: false }}
        emptyText="Chưa có bệnh án"
        onRowClick={(row) =>
          navigate(`/medical-records/${row.medical_record_id}`, {
            state: selfView ? { selfView: true } : { fromPatientRecords: patientId },
          })
        }
        columns={[
          {
            title: 'Mã',
            width: 100,
            dataIndex: 'medical_record_id',
            render: (value: number) => (
              <span className="dm-patient-record-code">
                <span className="num">#{value}</span>
                <RightOutlined aria-hidden />
              </span>
            ),
          },
          {
            title: 'Loại',
            width: 80,
            dataIndex: 'record_type',
            render: (value: RecordType) => <RecordTypeBadge type={value} />,
          },
          {
            title: 'Trạng thái',
            width: 156,
            dataIndex: 'status',
            render: (value: MedicalRecordStatus) => <MedicalRecordStatusTag status={value} />,
          },
          {
            title: 'Khám lần đầu',
            width: 162,
            dataIndex: 'first_visit_at',
            render: (value: string | null) => firstVisitText(value),
          },
          {
            title: 'Lần khám gần nhất',
            width: 150,
            dataIndex: 'last_visit_date',
            render: (value: string | null) => (value ? formatDate(value) : EMPTY_VALUE),
          },
          {
            title: 'Dặn dò',
            className: 'dm-cell-wide',
            dataIndex: 'instructions',
            render: (value: string | null) => <CompactText value={value ?? EMPTY_VALUE} />,
          },
        ]}
      />
    </Panel>
  );
}

/** Chỉ đọc lịch sử sau khi đã tải được bệnh nhân. Hai thẻ dùng chung một truy vấn. */
function PatientTabs({ patient }: { patient: PatientData }) {
  const history = usePatientHistory(patient.user_id);
  const { search, hash } = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(search);
  const records = params.get('tab') === 'records' || hash === '#patient-records';

  function changeTab(tab: string) {
    if (tab === 'records') params.set('tab', 'records');
    else params.delete('tab');
    void navigate({ search: params.toString(), hash: '' }, { replace: true });
  }

  return (
    <Tabs
      className="dm-patient-tabs"
      activeKey={records ? 'records' : 'account'}
      onChange={changeTab}
      items={[
        {
          key: 'account',
          icon: <UserOutlined aria-hidden />,
          label: 'Thông tin tài khoản',
          children: <AdministrativePanel patient={patient} />,
        },
        {
          key: 'records',
          icon: <FileTextOutlined aria-hidden />,
          label: (
            <span className="dm-patient-tabs__label">
              Bệnh án{' '}
              {history.data && (
                <span className="dm-patient-tabs__count num">{history.data.length}</span>
              )}
            </span>
          ),
          forceRender: true,
          children: <RecordsTable patientId={patient.user_id} history={history} />,
        },
      ]}
    />
  );
}

/**
 * Trang chi tiết bệnh nhân (spec B, mục 8.3): thông tin hành chính, "Sửa thông tin", "Tạo bệnh án" (bệnh
 * nhân điền sẵn) và panel "Bệnh án".
 */
export function PatientDetailPage() {
  const id = Number(useParams().id);
  const { data, error, isPending } = usePatient(id);
  const editModal = useEntityModal<ProfileFormValues, PatientData>((patient) =>
    patient ? toFormValues(patient) : {},
  );
  const [creatingRecord, setCreatingRecord] = useState(false);

  const fallbackTitle = `Bệnh nhân #${id}`;
  if (error) {
    return (
      <Page title={fallbackTitle} back={BACK}>
        <QueryErrorAlert error={error} />
      </Page>
    );
  }
  if (isPending) {
    return (
      <Page title={fallbackTitle} back={BACK}>
        <Skeleton active />
      </Page>
    );
  }
  return (
    <Page
      title={data.full_name}
      subtitle={
        <span>
          Mã BN <span className="num">#{data.user_id}</span> · {data.phone}
        </span>
      }
      back={BACK}
      actions={
        <>
          <Button onClick={() => editModal.openEdit(data)}>Sửa thông tin</Button>
          <Button type="primary" onClick={() => setCreatingRecord(true)}>
            Tạo bệnh án
          </Button>
        </>
      }
    >
      <PatientTabs key={id} patient={data} />
      <EditPatientModal modal={editModal} />
      <CreateRecordModal
        open={creatingRecord}
        patient={{ id: data.user_id, name: data.full_name, phone: data.phone }}
        onClose={() => setCreatingRecord(false)}
      />
    </Page>
  );
}
