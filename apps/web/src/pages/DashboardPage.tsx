import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  MedicineBoxOutlined,
  RightOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  MEDICAL_RECORD_STATUSES,
  MEDICAL_RECORD_STATUS_LABELS,
  vietnamDate,
  type DashboardList,
  type MedicalRecordListItem,
  type MedicalRecordStatus,
  type MedicalRecordStatusCounts,
  type TodayVisitItem,
} from '@drmayday/shared';
import { AutoComplete, Button, Input, Skeleton } from 'antd';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useDashboardSummary } from '../clinical/dashboard-api';
import { usePatientSearch } from '../clinical/patients-api';
import { RecordTypeBadge } from '../clinical/record-type';
import { MedicalRecordStatusTag } from '../clinical/status';
import { CompactText } from '../components/crud/CompactText';
import { EntityTable } from '../components/crud/EntityTable';
import { QueryErrorAlert } from '../components/crud/QueryErrorAlert';
import { Page } from '../layout/Page';
import { Panel } from '../layout/Panel';
import { formatDate } from '../lib/format-date';
import { useDebouncedValue } from '../lib/use-debounced-value';
import { useProfile } from '../profile/profile-api';
import { useIsPatient } from '../profile/use-is-patient';
import { MEDICAL_RECORD_STATUS_TONES } from '../clinical/status-tones';
import { BarList } from '../components/charts/BarList';
import './dashboard.css';

const MAIN_STATUSES = [
  { status: 'pending', Icon: ClockCircleOutlined },
  { status: 'in_progress', Icon: MedicineBoxOutlined },
  { status: 'completed', Icon: CheckCircleOutlined },
] as const;

function Total({ value }: { value: number }) {
  return (
    <span className="dm-total">
      Tổng <span className="num">{value}</span>
    </span>
  );
}

/** Chọn một gợi ý để mở trực tiếp. Enter khi chưa chọn xem cả danh sách. */
function PatientLookup() {
  const navigate = useNavigate();
  const [input, setInput] = useState('');
  const keyword = input.trim();
  const term = useDebouncedValue(keyword, 300);
  const ready = keyword !== '' && term === keyword;
  const { data, isFetching, isError, isPlaceholderData } = usePatientSearch(
    { keyword: term, page: 1, limit: 6 },
    ready,
  );
  const waiting = !ready || isFetching || isPlaceholderData;
  const options =
    waiting || isError
      ? []
      : (data?.items ?? []).map((patient) => ({
          value: String(patient.user_id),
          label: (
            <div className="dm-lookup__result">
              <strong>{patient.full_name}</strong>
              <span>{[patient.year_of_birth, patient.phone].filter(Boolean).join(' · ')}</span>
            </div>
          ),
        }));

  return (
    <form
      role="search"
      className="dm-lookup"
      onSubmit={(event) => {
        event.preventDefault();
        navigate('/patients', { state: { keyword } });
      }}
    >
      <AutoComplete
        value={input}
        onChange={setInput}
        options={options}
        onSelect={(id) => navigate('/patients/' + id)}
        defaultActiveFirstOption={false}
        notFoundContent={
          !keyword
            ? null
            : waiting
              ? 'Đang tìm…'
              : isError
                ? 'Không tải được danh sách'
                : 'Không tìm thấy bệnh nhân'
        }
      >
        <Input
          aria-label="Tìm bệnh nhân"
          placeholder="Tên hoặc SĐT bệnh nhân"
          autoComplete="off"
          allowClear
          prefix={<SearchOutlined aria-hidden />}
        />
      </AutoComplete>
      <Button htmlType="submit" type="primary">
        Tìm kiếm
      </Button>
    </form>
  );
}

function StatTiles({ counts }: { counts: MedicalRecordStatusCounts }) {
  return (
    <section aria-label="Bệnh án theo trạng thái" className="dm-stats">
      {MAIN_STATUSES.map(({ status, Icon }) => (
        <Link
          key={status}
          className={`dm-stat dm-stat--${status}`}
          to={`/medical-records?view=table&status=${status}`}
        >
          <Icon aria-hidden />
          <span className="dm-stat__label">{MEDICAL_RECORD_STATUS_LABELS[status]}</span>
          <span className="dm-stat__value num">{counts[status]}</span>
          <RightOutlined aria-hidden />
        </Link>
      ))}
      <div className="dm-stats__more">
        <Link to="/medical-records?view=table&status=draft">
          {MEDICAL_RECORD_STATUS_LABELS.draft} <span className="num">{counts.draft}</span>
        </Link>{' '}
        ·{' '}
        <Link to="/medical-records?view=table&status=cancelled">
          {MEDICAL_RECORD_STATUS_LABELS.cancelled} <span className="num">{counts.cancelled}</span>
        </Link>
      </div>
    </section>
  );
}

function StatusBreakdownPanel({ counts }: { counts: MedicalRecordStatusCounts }) {
  const total = MEDICAL_RECORD_STATUSES.reduce((sum, status) => sum + counts[status], 0);
  return (
    <Panel title="Bệnh án theo trạng thái" extra={<Total value={total} />}>
      <BarList
        unit="bệnh án"
        items={MEDICAL_RECORD_STATUSES.map((status) => ({
          key: status,
          label: MEDICAL_RECORD_STATUS_LABELS[status],
          value: counts[status],
          tone: MEDICAL_RECORD_STATUS_TONES[status],
        }))}
      />
    </Panel>
  );
}

function VisitsTodayPanel({ visits }: { visits: DashboardList<TodayVisitItem> }) {
  const navigate = useNavigate();
  return (
    <Panel title="Phiên khám hôm nay" extra={<Total value={visits.total} />} flush>
      <EntityTable<TodayVisitItem>
        rowKey="visit_id"
        data={visits.items}
        loading={false}
        emptyText="Chưa có phiên khám hôm nay"
        onRowClick={(row) => navigate(`/medical-records/${row.medical_record_id}`)}
        columns={[
          {
            title: 'Bệnh án',
            width: '16%',
            render: (_, row) => (
              <>
                <span className="num dm-visit-id">#{row.medical_record_id}</span>
                <span className="dm-visit-sub">Lần {row.visit_number}</span>
              </>
            ),
          },
          {
            title: 'Bệnh nhân',
            dataIndex: 'patient_name',
            render: (name: string) => <CompactText className="dm-cell-title" value={name} />,
          },
          {
            title: 'Bác sĩ và phòng khám',
            render: (_, row) => (
              <>
                <CompactText value={row.doctor_name} />
                <CompactText className="dm-visit-sub" value={row.room_name ?? 'Chưa phân phòng'} />
              </>
            ),
          },
          {
            title: 'Trạng thái',
            dataIndex: 'record_status',
            width: 145,
            render: (value: MedicalRecordStatus) => <MedicalRecordStatusTag status={value} />,
          },
        ]}
      />
      {visits.total > visits.items.length && (
        <div className="dm-dashboard-note">
          Đang hiển thị {visits.items.length} trong {visits.total} phiên khám.
        </div>
      )}
    </Panel>
  );
}

function MyQueuePanel({ queue }: { queue: DashboardList<MedicalRecordListItem> }) {
  return (
    <Panel
      flush
      className="dm-assigned"
      title="Bệnh án tôi phụ trách"
      extra={<Total value={queue.total} />}
    >
      {queue.items.length === 0 ? (
        <p className="dm-dashboard-note">Không có bệnh án đang khám</p>
      ) : (
        <div className="dm-queue">
          {queue.items.map((record) => (
            <Link
              key={record.medical_record_id}
              className="dm-queue__item"
              to={`/medical-records/${record.medical_record_id}`}
              aria-label={`Bệnh án #${record.medical_record_id}`}
            >
              <span className="num dm-visit-id">#{record.medical_record_id}</span>
              <strong>{record.patient_name}</strong>
              <RecordTypeBadge type={record.record_type} />
              <span className="dm-visit-sub">
                {record.patient_phone} · Lần {record.visit_count}
                {record.last_visit_date && ' · ' + formatDate(record.last_visit_date)}
              </span>
              {record.next_appointment_date && (
                <span className="dm-queue__appointment">
                  Hẹn {formatDate(record.next_appointment_date)}
                </span>
              )}
            </Link>
          ))}
        </div>
      )}
      <Link className="dm-queue__more" to="/medical-records?view=board&mine=1">
        Xem trên bảng cột <RightOutlined aria-hidden />
      </Link>
    </Panel>
  );
}

// Nếu hai danh sách chênh lệch nhiều, dàn danh sách ngắn thành hàng ngang.
function dashboardLayout(visits: number, assigned?: number) {
  if (assigned && visits - assigned * 1.4 > 3)
    return 'dm-dashboard__lists dm-dashboard__lists--queue-first';
  const balanced = assigned != null && Math.abs(visits - assigned * 1.4) <= 3;
  return balanced ? 'dm-dashboard__lists dm-dashboard__lists--split' : 'dm-dashboard__lists';
}

export function DashboardPage() {
  const isPatient = useIsPatient();
  const profileError = useProfile().error;
  const { data, error: summaryError } = useDashboardSummary(isPatient === false);
  const error = profileError ?? summaryError;
  const subtitle = `Hôm nay ${formatDate(data?.today ?? vietnamDate())}`;

  if (isPatient === true) {
    return (
      <Page title="Tổng quan" subtitle={subtitle}>
        <Panel className="dm-personal-menu" title="Hồ sơ của tôi" flush>
          <Link to="/profile">
            <span>Thông tin tài khoản</span>
            <RightOutlined aria-hidden />
          </Link>
          <Link to="/medical-records">
            <span>Bệnh án</span>
            <RightOutlined aria-hidden />
          </Link>
          <Link to="/uas7">
            <span>Chấm điểm UAS7</span>
            <RightOutlined aria-hidden />
          </Link>
          <p>Trang web dành cho nhân viên y tế. Bệnh nhân vui lòng dùng ứng dụng di động</p>
        </Panel>
      </Page>
    );
  }
  return (
    <Page title="Tổng quan" subtitle={subtitle} actions={isPatient === false && <PatientLookup />}>
      <QueryErrorAlert error={error} />
      {data ? (
        <div className="dm-dashboard">
          <div className="dm-dashboard__heading">
            <h2>Bệnh án</h2>
            <Link to="/medical-records?view=table">
              Tất cả bệnh án <RightOutlined aria-hidden />
            </Link>
          </div>
          <StatTiles counts={data.status_counts} />
          <div
            className={dashboardLayout(data.visits_today.items.length, data.my_queue?.items.length)}
          >
            <VisitsTodayPanel visits={data.visits_today} />
            {data.my_queue && <MyQueuePanel queue={data.my_queue} />}
          </div>
          <StatusBreakdownPanel counts={data.status_counts} />
        </div>
      ) : (
        !error && <Skeleton active />
      )}
    </Page>
  );
}
