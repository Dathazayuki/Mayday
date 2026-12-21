import {
  MEDICAL_RECORD_STATUS_LABELS,
  type MedicalRecordCountsQuery,
  type MedicalRecordListItem,
  type MedicalRecordStatus,
} from '@drmayday/shared';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { boardMove } from '../../../clinical/board-rules';
import { useStatusCounts } from '../../../clinical/medical-records-api';
import { QueryErrorAlert } from '../../../components/crud/QueryErrorAlert';
import { BoardColumn } from './BoardColumn';
import { RecordCard, type RecordCardAction } from './RecordCard';
import { useTransitions } from './TransitionModals';
import './record-board.css';

/**
 * Cột của bảng (spec B, mục 8.5, D-B25): Chờ tiếp nhận, Đang khám, Hoàn tất đầy đủ; Nháp thu gọn (B không
 * tạo nháp, D-B4); Đã huỷ thu gọn và chỉ hiện khi bật công tắc (trạng thái cuối, D-B7).
 */
const COLUMNS: readonly { status: MedicalRecordStatus; collapsible: boolean }[] = [
  { status: 'draft', collapsible: true },
  { status: 'pending', collapsible: false },
  { status: 'in_progress', collapsible: false },
  { status: 'completed', collapsible: false },
  { status: 'cancelled', collapsible: true },
];

/**
 * Chế độ cột kiểu Trello của trang bệnh án (spec B, mục 8.5–8.6). Thẻ và thao tác theo `allowed_actions`;
 * kéo thả HTML5 gốc theo bảng đích của board-rules. Nút trên thẻ và kéo thả mở cùng hộp xác nhận
 * (`useTransitions`): thả không bao giờ gọi API ngay, không cập nhật lạc quan.
 */
export function RecordBoard({
  filter,
  showCancelled,
}: {
  filter: MedicalRecordCountsQuery;
  showCancelled: boolean;
}) {
  const navigate = useNavigate();
  const counts = useStatusCounts(filter);
  const [mobileColumn, setMobileColumn] = useState<MedicalRecordStatus>('pending');
  const transitions = useTransitions();
  const [expanded, setExpanded] = useState<ReadonlySet<MedicalRecordStatus>>(() => new Set());
  /** Thẻ đang được kéo; null khi không kéo. */
  const [dragged, setDragged] = useState<MedicalRecordListItem | null>(null);
  const moveTo = (status: MedicalRecordStatus) =>
    dragged && boardMove(dragged.status, status, dragged.allowed_actions);

  const visibleStatuses = COLUMNS.map(({ status }) => status).filter(
    (status) => status !== 'cancelled' || showCancelled,
  );

  const activeColumn = visibleStatuses.includes(mobileColumn) ? mobileColumn : 'pending';

  function toggle(status: MedicalRecordStatus) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next;
    });
  }

  function handleAction(action: RecordCardAction, record: MedicalRecordListItem) {
    const path = `/medical-records/${record.medical_record_id}`;
    if (action === 'open') navigate(path);
    // "Thêm phiên khám": mở chi tiết, cuộn tới panel phiên khám (id "visits", màn chi tiết của B5).
    else if (action === 'add_visit') navigate(`${path}#visits`);
    else transitions.start(action, record);
  }

  function dropOn(status: MedicalRecordStatus) {
    const kind = moveTo(status);
    setDragged(null);
    if (dragged && kind) transitions.start(kind, dragged);
  }

  return (
    <>
      <QueryErrorAlert error={counts.error} />
      <div className="dm-board-nav" role="group" aria-label="Chọn cột bệnh án">
        {visibleStatuses.map((status) => (
          <button
            type="button"
            key={status}
            aria-pressed={activeColumn === status}
            onClick={() => {
              setMobileColumn(status);
              if (!expanded.has(status)) setExpanded((current) => new Set(current).add(status));
            }}
          >
            {MEDICAL_RECORD_STATUS_LABELS[status]}
            {counts.data && <span className="num">{counts.data[status]}</span>}
          </button>
        ))}
      </div>
      <div className="dm-board">
        {COLUMNS.filter(({ status }) => visibleStatuses.includes(status)).map(
          ({ status, collapsible }) => (
            <BoardColumn
              key={status}
              status={status}
              activeOnMobile={status === activeColumn}
              filter={filter}
              count={counts.data?.[status]}
              collapsed={collapsible && !expanded.has(status)}
              onToggle={collapsible ? () => toggle(status) : undefined}
              drop={dragged ? (moveTo(status) ? 'target' : 'muted') : 'idle'}
              onDrop={() => dropOn(status)}
              renderCard={(record) => (
                <RecordCard
                  key={record.medical_record_id}
                  record={record}
                  busy={transitions.pendingId === record.medical_record_id}
                  draggable={visibleStatuses.some(
                    (to) => boardMove(record.status, to, record.allowed_actions) !== null,
                  )}
                  onAction={handleAction}
                  onDragStart={setDragged}
                  onDragEnd={() => setDragged(null)}
                />
              )}
            />
          ),
        )}
      </div>
      {transitions.modals}
    </>
  );
}
