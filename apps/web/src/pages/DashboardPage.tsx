import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  FileTextOutlined,
  MedicineBoxOutlined,
  MobileOutlined,
} from '@ant-design/icons';
import {
  MEDICAL_RECORD_STATUSES,
  MEDICAL_RECORD_STATUS_LABELS,
  vietnamDate,
  vietnamGreeting,
  vietnamWeekday,
  type DashboardList,
  type DashboardSummaryData,
  type MedicalRecordListItem,
  type MedicalRecordStatus,
  type MedicalRecordStatusCounts,
  type TodayVisitItem,
} from '@drmayday/shared';
import { Skeleton, Space } from 'antd';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../auth/useAuth';
import { useDashboardSummary } from '../clinical/dashboard-api';
import { MedicalRecordStatusTag } from '../clinical/status';
import { MEDICAL_RECORD_STATUS_TONES } from '../clinical/status-tones';
import { BarList } from '../components/charts/BarList';
import { EntityTable } from '../components/crud/EntityTable';
import { QueryErrorAlert } from '../components/crud/QueryErrorAlert';
import { EmptyState } from '../components/EmptyState';
import { PersonCell } from '../components/PersonCell';
import { Page } from '../layout/Page';
import { Panel } from '../layout/Panel';
import { formatDate } from '../lib/format-date';
import { useProfile } from '../profile/profile-api';
import { useIsPatient } from '../profile/use-is-patient';
import { ToneIcon } from '../theme/ToneIcon';
import { RecordCardSummary } from './clinical/records/RecordCard';

/** Ba ô số liệu chính (spec B, mục 8.8) kèm icon; Nháp và Đã huỷ gộp ở ô thứ tư. */
const MAIN_STATUSES: readonly { status: MedicalRecordStatus; icon: ReactNode }[] = [
  { status: 'pending', icon: <ClockCircleOutlined /> },
  { status: 'in_progress', icon: <MedicineBoxOutlined /> },
  { status: 'completed', icon: <CheckCircleOutlined /> },
];

/** Tổng số của một khối danh sách, đặt ở góc phải Panel. */
function Total({ value }: { value: number }) {
  return (
    <span className="dm-total">
      Tổng <span className="num">{value}</span>
    </span>
  );
}

/** Banner chào đầu trang: lời chào theo buổi, thứ/ngày, tóm tắt việc hôm nay, lối tắt sang bảng cột. */
function WelcomeBanner({ data }: { data: DashboardSummaryData }) {
  const { user } = useAuth();
  const name = user?.full_name;
  return (
    <section className="dm-hero" aria-label="Chào mừng">
      <div className="dm-hero__text">
        <div className="dm-hero__date">
          {vietnamWeekday(data.today)}, {formatDate(data.today)}
        </div>
        <h2 className="dm-hero__title">
          {vietnamGreeting()}
          {name && `, ${name}`}
        </h2>
        <p className="dm-hero__summary">
          <span className="num">{data.visits_today.total}</span> phiên khám hôm nay ·{' '}
          <span className="num">{data.status_counts.pending}</span> bệnh án chờ tiếp nhận
        </p>
      </div>
      <Link className="dm-hero__cta" to="/medical-records?view=board">
        Mở bảng bệnh án
      </Link>
    </section>
  );
}

/** Hàng ô số liệu: bấm ô → bảng bệnh án lọc theo trạng thái đó. */
function StatTiles({ counts }: { counts: MedicalRecordStatusCounts }) {
  return (
    <div className="dm-stats">
      {MAIN_STATUSES.map(({ status, icon }) => (
        <Link key={status} className="dm-stat" to={`/medical-records?view=table&status=${status}`}>
          <ToneIcon tone={MEDICAL_RECORD_STATUS_TONES[status]}>{icon}</ToneIcon>
          <span className="dm-stat__label">{MEDICAL_RECORD_STATUS_LABELS[status]}</span>
          <span className="dm-stat__value num">{counts[status]}</span>
        </Link>
      ))}
      <div className="dm-stat dm-stat--static">
        <ToneIcon tone="slate">
          <FileTextOutlined />
        </ToneIcon>
        <span className="dm-stat__label">Khác</span>
        <span className="dm-stats__more">
          {MEDICAL_RECORD_STATUS_LABELS.draft} <span className="num">{counts.draft}</span> ·{' '}
          {MEDICAL_RECORD_STATUS_LABELS.cancelled} <span className="num">{counts.cancelled}</span>
        </span>
      </div>
    </div>
  );
}

/** Phân bố bệnh án theo đủ 5 trạng thái (thanh ngang, nhãn trực tiếp). */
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

/** "Phiên khám hôm nay": tổng + tối đa 10 dòng; bấm dòng → màn chi tiết bệnh án. */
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
            title: 'Mã hồ sơ',
            dataIndex: 'medical_record_id',
            render: (value: number) => <span className="num dm-code">#{value}</span>,
          },
          {
            title: 'Bệnh nhân',
            dataIndex: 'patient_name',
            render: (value: string) => <PersonCell name={value} />,
          },
          {
            title: 'Lần khám',
            dataIndex: 'visit_number',
            render: (value: number) => `Lần ${value}`,
          },
          { title: 'Bác sĩ', dataIndex: 'doctor_name' },
          {
            title: 'Phòng',
            dataIndex: 'room_name',
            render: (value: string | null) =>
              value ?? <span className="dm-muted">Chưa phân phòng</span>,
          },
          {
            title: 'Trạng thái hồ sơ',
            dataIndex: 'record_status',
            render: (value: MedicalRecordStatus) => <MedicalRecordStatusTag status={value} />,
          },
        ]}
      />
    </Panel>
  );
}

/** "Bệnh án tôi phụ trách": tổng + tối đa 10 thẻ rút gọn, link sang bảng cột lọc "Tôi phụ trách". */
function MyQueuePanel({ queue }: { queue: DashboardList<MedicalRecordListItem> }) {
  return (
    <Panel
      title="Bệnh án tôi phụ trách"
      extra={
        <Space size={16}>
          <Total value={queue.total} />
          <Link to="/medical-records?view=board&mine=1">Xem trên bảng cột</Link>
        </Space>
      }
    >
      {queue.items.length === 0 ? (
        <EmptyState
          icon={<MedicineBoxOutlined />}
          title="Không có bệnh án đang khám"
          description="Bệnh án bạn phụ trách sẽ hiện ở đây khi được tiếp nhận."
        />
      ) : (
        <div className="dm-queue">
          {queue.items.map((record) => (
            <Link
              key={record.medical_record_id}
              className="dm-card"
              to={`/medical-records/${record.medical_record_id}`}
              aria-label={`Bệnh án #${record.medical_record_id}`}
            >
              <RecordCardSummary record={record} />
            </Link>
          ))}
        </div>
      )}
    </Panel>
  );
}

/**
 * Tổng quan (spec B, mục 8.8; MT-123 đã chốt; giao diện đợt 2): banner chào, số bệnh án theo trạng thái,
 * phân bố trạng thái, phiên khám hôm nay, bệnh án tôi phụ trách (chỉ khi `my_queue` khác null). Web dành
 * cho nhân viên (docs/01 dòng 24): bệnh nhân chỉ thấy lời nhắn, không gọi API.
 */
export function DashboardPage() {
  const isPatient = useIsPatient();
  // Hồ sơ lỗi thì không biết là nhân viên hay bệnh nhân: hiện lỗi thay vì chờ mãi.
  const profileError = useProfile().error;
  const { data, error: summaryError } = useDashboardSummary(isPatient === false);
  const error = profileError ?? summaryError;
  const subtitle = `Hôm nay ${formatDate(data?.today ?? vietnamDate())}`;

  if (isPatient === true) {
    return (
      <Page title="Tổng quan" subtitle={subtitle}>
        <Panel>
          <EmptyState
            icon={<MobileOutlined />}
            title="Trang web dành cho nhân viên y tế. Bệnh nhân vui lòng dùng ứng dụng di động"
            description="Ứng dụng DrMayDay giúp bạn chấm điểm UAS7, ghi nhận tổn thương da và xem bệnh án."
          />
        </Panel>
      </Page>
    );
  }
  return (
    <Page title="Tổng quan" subtitle={subtitle}>
      <QueryErrorAlert error={error} />
      {data ? (
        <>
          <WelcomeBanner data={data} />
          <StatTiles counts={data.status_counts} />
          <div className="dm-dash-grid">
            <VisitsTodayPanel visits={data.visits_today} />
            <StatusBreakdownPanel counts={data.status_counts} />
          </div>
          {data.my_queue && <MyQueuePanel queue={data.my_queue} />}
        </>
      ) : (
        !error && <Skeleton active />
      )}
    </Page>
  );
}
