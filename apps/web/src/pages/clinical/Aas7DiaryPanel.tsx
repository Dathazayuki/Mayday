import { BarChartOutlined } from '@ant-design/icons';
import {
  AAS7_DAILY_MAX,
  AAS7_DIARY_WEEK_MAX,
  AAS7_SEVERITY_TONES,
  AAS7_WEEK_DAYS,
  describeError,
  isoDateRange,
  isValidIsoDate,
  type Aas7ScoreData,
  type Aas7WeekData,
} from '@drmayday/shared';
import { Button, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useAas7Week, usePatientAas7History } from '../../clinical/aas7-api';
import { DailyBars } from '../../components/charts/DailyBars';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { Panel } from '../../layout/Panel';
import { formatDate } from '../../lib/format-date';
import { StatusBadge } from '../../theme/StatusBadge';
import './uas7.css';

const scoreCell = (value: number | null) =>
  value === null ? <span className="dm-muted">—</span> : <span className="num">{value}</span>;

const COLUMNS: ColumnsType<Aas7ScoreData> = [
  { title: 'Ngày', dataIndex: 'score_date', render: (date: string) => formatDate(date) },
  {
    title: 'Phù mạch',
    dataIndex: 'has_swelling',
    render: (hasSwelling: boolean) => (
      <StatusBadge tone={hasSwelling ? 'amber' : 'green'}>
        {hasSwelling ? 'Có' : 'Không'}
      </StatusBadge>
    ),
  },
  {
    title: 'Thời điểm',
    dataIndex: 'onset_time',
    render: (time: string | null) => time ?? <span className="dm-muted">—</span>,
  },
  { title: 'Khó chịu', dataIndex: 'discomfort_score', render: scoreCell },
  { title: 'Hạn chế HĐ', dataIndex: 'activity_impact_score', render: scoreCell },
  { title: 'Ngoại hình', dataIndex: 'appearance_impact_score', render: scoreCell },
  { title: 'Độ nặng', dataIndex: 'overall_severity_score', render: scoreCell },
  {
    title: 'Tổng ngày',
    dataIndex: 'daily_score',
    render: (value: number) => <span className="num dm-strong">{value}</span>,
  },
];

function WeekOverview({ week, scores }: { week: Aas7WeekData; scores: Aas7ScoreData[] }) {
  const byDate = new Map(scores.map((score) => [score.score_date, score]));
  const period =
    isValidIsoDate(week.start_date) && isValidIsoDate(week.end_date)
      ? isoDateRange(week.start_date, week.end_date)
      : [];
  const bars = period.map((date) => {
    const score = byDate.get(date);
    const label = formatDate(date).slice(0, 5);
    return {
      key: date,
      label,
      value: score ? score.daily_score : null,
      title: score
        ? score.has_swelling
          ? `${label}: có phù mạch, tổng ${score.daily_score}/${AAS7_DAILY_MAX}`
          : `${label}: không có phù mạch, tổng 0/${AAS7_DAILY_MAX}`
        : `${label}: chưa ghi nhật ký`,
    };
  });

  return (
    <div className="dm-uas7">
      <div className="dm-uas7__summary">
        <div className="dm-uas7__label">Tổng tuần</div>
        <div className="dm-uas7__score num">
          {week.week_score}/{AAS7_DIARY_WEEK_MAX}
        </div>
        <StatusBadge tone={AAS7_SEVERITY_TONES[week.severity_label] ?? 'neutral'}>
          {week.severity_label}
        </StatusBadge>
        <dl className="dm-uas7__facts">
          <dt>Đã chấm</dt>
          <dd>
            <span className="num">
              {week.completed_days}/{AAS7_WEEK_DAYS}
            </span>{' '}
            ngày
          </dd>
          <dt>Có phù mạch</dt>
          <dd>
            <span className="num">{week.swelling_days}</span> ngày
          </dd>
          <dt>Kỳ tính</dt>
          <dd>
            {formatDate(week.start_date)} → {formatDate(week.end_date)}
          </dd>
        </dl>
      </div>
      {bars.length > 0 && (
        <DailyBars
          bars={bars}
          max={AAS7_DAILY_MAX}
          ariaLabel={`Tổng điểm nhật ký AAS7 từng ngày, thang 0 đến ${AAS7_DAILY_MAX}`}
        />
      )}
    </div>
  );
}

/** Nhật ký AAS7 (phù mạch) của bệnh nhân: tổng 7 ngày gần nhất kèm biểu đồ và lịch sử từng ngày. */
export function Aas7DiaryPanel({
  patientId,
  patientView = false,
}: {
  patientId: number;
  patientView?: boolean;
}) {
  const week = useAas7Week(patientId);
  const history = usePatientAas7History(patientId);
  const errors = new Map(
    [week.error, history.error]
      .filter((error) => error !== null)
      .map((error) => [describeError(error), error]),
  );
  const validWeek = week.data && typeof week.data.week_score === 'string' ? week.data : null;
  const rows = Array.isArray(history.data) ? history.data : [];

  return (
    <Panel
      className="dm-uas-panel"
      title={patientView ? 'Tổng điểm tuần và lịch sử AAS7' : 'Nhật ký AAS7 (Phù mạch)'}
      icon={<BarChartOutlined />}
    >
      {[...errors].map(([message, error]) => (
        <QueryErrorAlert key={message} error={error} />
      ))}
      {patientView && errors.size > 0 && (
        <Button onClick={() => void Promise.all([week.refetch(), history.refetch()])}>
          Thử lại
        </Button>
      )}
      {validWeek && <WeekOverview week={validWeek} scores={rows} />}
      <Table
        rowKey="score_date"
        size="small"
        className="dm-uas-history"
        pagination={false}
        loading={history.isPending}
        columns={COLUMNS}
        dataSource={rows}
        scroll={{ x: 'max-content' }}
        locale={{
          emptyText: patientView
            ? 'Bạn chưa ghi nhật ký AAS7'
            : 'Bệnh nhân chưa ghi nhật ký AAS7',
        }}
      />
    </Panel>
  );
}
