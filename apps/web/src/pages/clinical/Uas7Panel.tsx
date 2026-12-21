import { LineChartOutlined } from '@ant-design/icons';
import {
  dailyScore,
  describeError,
  isoDateRange,
  isValidIsoDate,
  UAS7_DAILY_MAX,
  UAS7_FIELD_LABELS,
  UAS7_SEVERITY_TONES,
  UAS7_WEEK_DAYS,
  UAS7_WEEK_MAX,
  type Uas7ScoreData,
  type Uas7WeekData,
} from '@drmayday/shared';
import { Button, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { usePatientUas7History, useUas7Week } from '../../clinical/uas7-api';
import { DailyBars } from '../../components/charts/DailyBars';
import { CompactText } from '../../components/crud/CompactText';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { Panel } from '../../layout/Panel';
import { formatDate } from '../../lib/format-date';
import { StatusBadge } from '../../theme/StatusBadge';
import './uas7.css';

/** Tổng ngày tính từ hai điểm thành phần (API có bản trả `total_score` thay cho `daily_score`). */
const dayTotal = (score: Uas7ScoreData) => dailyScore(score.iss7, score.hss7);

const COLUMNS: ColumnsType<Uas7ScoreData> = [
  {
    title: 'Ngày',
    width: '21%',
    dataIndex: 'score_date',
    render: (date: string) => formatDate(date),
  },
  {
    title: UAS7_FIELD_LABELS.iss7,
    dataIndex: 'iss7',
    align: 'center',
    width: '15%',
    render: (value: string) => <span className="num">{value}</span>,
  },
  {
    title: UAS7_FIELD_LABELS.hss7,
    dataIndex: 'hss7',
    align: 'center',
    width: '15%',
    render: (value: string) => <span className="num">{value}</span>,
  },
  {
    title: 'Tổng ngày',
    key: 'daily_score',
    align: 'center',
    width: '15%',
    render: (_: unknown, score: Uas7ScoreData) => (
      <span className="num dm-strong">{dayTotal(score)}</span>
    ),
  },
  {
    title: 'Ghi chú',
    dataIndex: 'note',
    render: (note: string | null) =>
      note ? <CompactText value={note} /> : <span className="dm-muted">—</span>,
  },
];

/** Tóm tắt tuần (điểm x/42, mức độ, số ngày đã chấm, kỳ tính) + biểu đồ tổng điểm từng ngày của kỳ. */
function WeekOverview({ week, scores }: { week: Uas7WeekData; scores: Uas7ScoreData[] }) {
  const byDate = new Map(scores.map((score) => [score.score_date, score]));
  // Kỳ tính không phải ngày hợp lệ (dữ liệu lỗi) thì bỏ biểu đồ, vẫn hiện phần tóm tắt.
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
      value: score ? dayTotal(score) : null,
      title: score
        ? `${label}: ${UAS7_FIELD_LABELS.iss7} ${score.iss7}, ${UAS7_FIELD_LABELS.hss7} ${score.hss7}, tổng ${dayTotal(score)}/${UAS7_DAILY_MAX}`
        : `${label}: chưa chấm điểm`,
    };
  });
  return (
    <div className="dm-uas7">
      <div className="dm-uas7__summary">
        <div className="dm-uas7__label">Tổng tuần</div>
        <div className="dm-uas7__score num">
          {week.completed_days === '0' ? 'Chưa chấm' : `${week.week_score}/${UAS7_WEEK_MAX}`}
        </div>
        {week.completed_days !== '0' && (
          <StatusBadge tone={UAS7_SEVERITY_TONES[week.severity_label] ?? 'neutral'}>
            {week.severity_label}
          </StatusBadge>
        )}
        <dl className="dm-uas7__facts">
          <dt>Đã chấm</dt>
          <dd>
            <span className="num">
              {week.completed_days}/{UAS7_WEEK_DAYS}
            </span>{' '}
            ngày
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
          max={UAS7_DAILY_MAX}
          ariaLabel={`Tổng điểm UAS7 từng ngày, thang 0 đến ${UAS7_DAILY_MAX}`}
        />
      )}
    </div>
  );
}

/** Điểm UAS7 của bệnh nhân: tổng 7 ngày gần nhất (kèm biểu đồ) và lịch sử chấm điểm từng ngày. */
export function Uas7Panel({
  patientId,
  patientView = false,
}: {
  patientId: number;
  patientView?: boolean;
}) {
  const week = useUas7Week(patientId);
  const history = usePatientUas7History(patientId);
  // Hai truy vấn có thể cùng lỗi (VD 3106): chỉ hiện mỗi thông báo một lần.
  const errors = new Map(
    [week.error, history.error]
      .filter((error) => error !== null)
      .map((error) => [describeError(error), error]),
  );
  return (
    <Panel
      className="dm-uas-panel"
      title={patientView ? 'Tổng điểm tuần và lịch sử UAS7' : 'Điểm UAS7'}
      icon={<LineChartOutlined />}
    >
      {[...errors].map(([message, error]) => (
        <QueryErrorAlert key={message} error={error} />
      ))}
      {patientView && errors.size > 0 && (
        <Button onClick={() => void Promise.all([week.refetch(), history.refetch()])}>
          Thử lại
        </Button>
      )}
      {week.data && <WeekOverview week={week.data} scores={history.data ?? []} />}
      {history.data && history.data.length > 0 && (
        <h3 className="dm-uas-heading">Nhật ký từng ngày</h3>
      )}
      {!history.isError && (
        <Table
          // Mỗi ngày tối đa một bản ghi (UNIQUE bệnh nhân + ngày) nên ngày là khoá hàng.
          rowKey="score_date"
          size="small"
          className="dm-uas-history"
          tableLayout="fixed"
          pagination={{ pageSize: UAS7_WEEK_DAYS, hideOnSinglePage: true, showSizeChanger: false }}
          loading={history.isPending}
          columns={COLUMNS}
          dataSource={history.data ?? []}
          locale={{
            emptyText: patientView ? 'Bạn chưa chấm điểm UAS7' : 'Bệnh nhân chưa chấm điểm UAS7',
          }}
        />
      )}
    </Panel>
  );
}
