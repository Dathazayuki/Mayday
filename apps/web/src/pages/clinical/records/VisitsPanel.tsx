import { CalendarOutlined } from '@ant-design/icons';
import type { MedicalRecordData, VisitData } from '@drmayday/shared';
import { Button, Collapse, Empty, Skeleton } from 'antd';
import { useEffect, useImperativeHandle, useState, type Ref } from 'react';
import { useLocation } from 'react-router';
import { useVisits } from '../../../clinical/visits-api';
import { QueryErrorAlert } from '../../../components/crud/QueryErrorAlert';
import { Panel } from '../../../layout/Panel';
import { formatDate } from '../../../lib/format-date';
import { VisitForm } from './VisitForm';

/** Id của panel: "Thêm phiên khám" trên thẻ của bảng cột mở `/medical-records/:id#visits` (B4). */
const VISITS_ANCHOR = 'visits';

export interface VisitNavigation {
  open: (visitId: number) => void;
}

/** "Lần n · dd/MM/yyyy · BS … · phòng …" (spec B, mục 8.7). */
function visitTitle(visit: VisitData): string {
  return [
    `Lần ${visit.visit_number}`,
    formatDate(visit.visit_date),
    `BS ${visit.doctor_name}`,
    visit.room_name ?? 'Chưa phân phòng',
  ].join(' · ');
}

/**
 * Panel "Phiên khám" (spec B, mục 8.7): mỗi phiên một mục `Collapse`, mở ra là `VisitForm`. Nút "Thêm
 * phiên khám" khi có `add_visit`; sửa phiên khi có `edit_visits`. Mở trang với `#visits` thì cuộn tới panel.
 */
export function VisitsPanel({
  ref,
  record,
  onAddVisit,
  readOnly = false,
}: {
  ref?: Ref<VisitNavigation>;
  record: MedicalRecordData;
  onAddVisit?: () => void;
  readOnly?: boolean;
}) {
  const { data, error, isPending } = useVisits(record.medical_record_id);
  const { hash } = useLocation();
  const allowed = readOnly ? [] : record.allowed_actions;
  const [expanded, setExpanded] = useState<string[]>([]);

  // Từ bảng điểm mở đúng phiên, giữ các phiên đang nhập dở.
  useImperativeHandle(
    ref,
    () => ({
      open(visitId) {
        const key = String(visitId);
        const heading = document.getElementById('visit-heading-' + key);
        if (!heading) return;
        setExpanded((keys) => (keys.includes(key) ? keys : [...keys, key]));
        heading.focus({ preventScroll: true });
        heading.scrollIntoView?.({ block: 'start' });
      },
    }),
    [],
  );

  useEffect(() => {
    if (hash === `#${VISITS_ANCHOR}` && !isPending) {
      document.getElementById(VISITS_ANCHOR)?.scrollIntoView({ block: 'start' });
    }
  }, [hash, isPending]);

  return (
    <Panel
      id={VISITS_ANCHOR}
      role="region"
      aria-label={readOnly ? 'Các lần khám' : 'Phiên khám'}
      title={readOnly ? 'Các lần khám' : 'Phiên khám'}
      icon={<CalendarOutlined />}
      extra={
        allowed.includes('add_visit') ? (
          <Button size="small" type="primary" onClick={onAddVisit}>
            Thêm phiên khám
          </Button>
        ) : null
      }
    >
      <QueryErrorAlert error={error} />
      {isPending ? (
        <Skeleton active />
      ) : data && data.length > 0 ? (
        <Collapse
          activeKey={expanded}
          onChange={setExpanded}
          items={data.map((visit) => ({
            key: visit.visit_id,
            label: (
              <span
                id={'visit-heading-' + visit.visit_id}
                className="dm-visit-heading"
                tabIndex={-1}
              >
                {visitTitle(visit)}
              </span>
            ),
            children: (
              <VisitForm
                visit={readOnly ? { ...visit, details: null } : visit}
                recordType={record.record_type}
                editable={allowed.includes('edit_visits')}
              />
            ),
          }))}
        />
      ) : (
        !error && <Empty description="Chưa có phiên khám" />
      )}
    </Panel>
  );
}
