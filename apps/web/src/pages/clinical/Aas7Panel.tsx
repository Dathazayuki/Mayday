import { AAS7_MAX, type VisitData } from '@drmayday/shared';
import { Button } from 'antd';
import { useVisits } from '../../clinical/visits-api';
import { CompactText } from '../../components/crud/CompactText';
import { EntityTable } from '../../components/crud/EntityTable';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { Panel } from '../../layout/Panel';
import { formatDate } from '../../lib/format-date';

function scoreLabel(visit: VisitData) {
  const score = visit.details?.chronic?.aas7_score;
  return score == null ? 'Chưa nhập' : `${score}/${AAS7_MAX}`;
}

export function Aas7Summary({ recordId }: { recordId: number }) {
  const { data } = useVisits(recordId);
  // Số thứ tự phiên do máy chủ cấp, không suy diễn từ ngày nhập.
  const latest = data?.reduce<VisitData | undefined>(
    (last, visit) => (!last || visit.visit_number > last.visit_number ? visit : last),
    undefined,
  );
  if (!latest?.details) return null;
  return (
    <Button
      type="link"
      className="dm-aas-summary"
      aria-controls="record-aas7"
      onClick={() => {
        const target = document.getElementById('record-aas7');
        target?.focus({ preventScroll: true });
        target?.scrollIntoView?.({ block: 'start' });
      }}
    >
      AAS7 lần {latest.visit_number} · {scoreLabel(latest)}
    </Button>
  );
}

/** AAS7 là điểm của từng phiên khám mạn. Không cộng giữa các phiên hoặc với UAS7. */
export function Aas7Panel({
  recordId,
  openVisit,
}: {
  recordId: number;
  openVisit: (id: number) => void;
}) {
  const { data, error, isPending } = useVisits(recordId);
  const visits = data
    ?.filter((visit) => visit.details != null)
    .sort((a, b) => b.visit_number - a.visit_number);
  return (
    <Panel title="Điểm AAS7 theo phiên khám" role="region" aria-label="Lịch sử AAS7" flush>
      <QueryErrorAlert error={error} />
      {!error && (
        <EntityTable<VisitData>
          rowKey="visit_id"
          data={visits}
          loading={isPending}
          emptyText="Chưa có phiên khám để ghi điểm AAS7"
          pagination={{ pageSize: 5, hideOnSinglePage: true, showSizeChanger: false }}
          columns={[
            {
              title: 'Phiên khám',
              width: 160,
              render: (_, visit) => (
                <span className="num">
                  Lần {visit.visit_number} · {formatDate(visit.visit_date)}
                </span>
              ),
            },
            { title: 'Bác sĩ', render: (_, visit) => <CompactText value={visit.doctor_name} /> },
            {
              title: 'Phù mạch (AAS7)',
              width: 165,
              render: (_, visit) => <strong className="num">{scoreLabel(visit)}</strong>,
            },
            {
              title: '',
              width: 128,
              render: (_, visit) => (
                <Button
                  aria-label={`Mở phiên khám lần ${visit.visit_number}`}
                  onClick={() => openVisit(visit.visit_id)}
                >
                  Mở phiên
                </Button>
              ),
            },
          ]}
        />
      )}
    </Panel>
  );
}
