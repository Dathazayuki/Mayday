import {
  dailyScore,
  describeError,
  UAS7_FIELD_LABELS,
  UAS7_WEEK_DAYS,
  UAS7_WEEK_MAX,
  type Uas7ScoreData,
} from '@drmayday/shared';
import { Button, Descriptions, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { usePatientUas7History, useUas7Week } from '../../clinical/uas7-api';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { Panel } from '../../layout/Panel';
import { formatDate } from '../../lib/format-date';

const COLUMNS: ColumnsType<Uas7ScoreData> = [
  { title: 'Ngày', dataIndex: 'score_date', render: (date: string) => formatDate(date) },
  {
    title: UAS7_FIELD_LABELS.iss7,
    dataIndex: 'iss7',
    render: (value: number) => <span className="num">{value}</span>,
  },
  {
    title: UAS7_FIELD_LABELS.hss7,
    dataIndex: 'hss7',
    render: (value: number) => <span className="num">{value}</span>,
  },
  {
    title: 'Tổng ngày',
    render: (_, score) => <span className="num">{dailyScore(score.iss7, score.hss7)}</span>,
  },
  { title: 'Ghi chú', dataIndex: 'note', render: (note: string | null) => note ?? '' },
];

/** Điểm UAS7 của bệnh nhân: tổng 7 ngày gần nhất và lịch sử chấm điểm từng ngày. */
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
    <Panel title={patientView ? 'Tổng điểm tuần và lịch sử UAS7' : 'Điểm UAS7'}>
      {[...errors].map(([message, error]) => (
        <QueryErrorAlert key={message} error={error} />
      ))}
      {patientView && errors.size > 0 && (
        <Button onClick={() => void Promise.all([week.refetch(), history.refetch()])}>
          Thử lại
        </Button>
      )}
      {week.data && (
        <Descriptions column={1} size="small" style={{ marginBottom: 16 }}>
          <Descriptions.Item label="Tổng tuần">
            <span className="num">
              {week.data.week_score}/{UAS7_WEEK_MAX}
            </span>
          </Descriptions.Item>
          <Descriptions.Item label="Mức độ">{week.data.severity_label}</Descriptions.Item>
          <Descriptions.Item label="Đã chấm">
            <span className="num">
              {week.data.completed_days}/{UAS7_WEEK_DAYS}
            </span>{' '}
            ngày
          </Descriptions.Item>
          <Descriptions.Item label="Kỳ tính">
            {formatDate(week.data.start_date)} → {formatDate(week.data.end_date)}
          </Descriptions.Item>
        </Descriptions>
      )}
      <Table
        // Mỗi ngày tối đa một bản ghi (UNIQUE bệnh nhân + ngày) nên ngày là khoá hàng.
        rowKey="score_date"
        size="small"
        pagination={false}
        loading={history.isPending}
        columns={COLUMNS}
        dataSource={history.data ?? []}
        locale={{
          emptyText: patientView ? 'Bạn chưa chấm điểm UAS7' : 'Bệnh nhân chưa chấm điểm UAS7',
        }}
      />
    </Panel>
  );
}
