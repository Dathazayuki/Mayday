import {
  CalendarOutlined,
  ClockCircleOutlined,
  EllipsisOutlined,
  MedicineBoxOutlined,
} from '@ant-design/icons';
import { MEDICAL_RECORD_ACTION_LABELS, type MedicalRecordListItem } from '@drmayday/shared';
import { Button, Dropdown, Spin, type MenuProps } from 'antd';
import type { TransitionKind } from '../../../clinical/board-rules';
import { RecordTypeBadge } from '../../../clinical/record-type';
import { CompactText } from '../../../components/crud/CompactText';
import { firstVisitText, formatDate, formatShortDateTime } from '../../../lib/format-date';
import './record-card.css';

/** Thao tác từ thẻ: mở màn chi tiết, thêm phiên khám (mở chi tiết), hoặc một chuyển trạng thái. */
export type RecordCardAction = 'open' | 'add_visit' | TransitionKind;

/** Nút chính hiện ngay trên thẻ khi có trong `allowed_actions` (spec B, mục 8.6). */
const PRIMARY_ACTIONS = ['accept', 'complete'] as const;

/** Chân thẻ theo trạng thái (spec B, mục 8.6). */
function CardFooter({ record }: { record: MedicalRecordListItem }) {
  switch (record.status) {
    case 'draft':
    case 'pending':
      // CSDL không lưu ai tạo hồ sơ nên thẻ không ghi "tự khai" (D-B9).
      return (
        <div className="dm-card__meta dm-card__schedule">
          <ClockCircleOutlined aria-hidden />
          {firstVisitText(record.first_visit_at, (iso) => `Đến khám ${formatShortDateTime(iso)}`)}
        </div>
      );
    case 'in_progress':
    case 'completed':
      return (
        <div className="dm-card__meta">
          {record.assigned_doctor_name && (
            <div className="dm-card__schedule">
              <MedicineBoxOutlined aria-label="Bác sĩ phụ trách" />
              <CompactText value={record.assigned_doctor_name} />
            </div>
          )}
          {record.last_visit_date && (
            <div className="dm-card__schedule">
              <ClockCircleOutlined aria-hidden />
              Lần {record.visit_count} · {formatDate(record.last_visit_date)}
            </div>
          )}
          {record.next_appointment_date && (
            <div className="dm-card__schedule dm-card__appointment">
              <CalendarOutlined aria-hidden />
              Hẹn {formatDate(record.next_appointment_date)}
            </div>
          )}
        </div>
      );
    case 'cancelled':
      return null;
  }
}

/** Nội dung thẻ: mã + loại, họ tên, SĐT, chân theo trạng thái. */
export function RecordCardSummary({ record }: { record: MedicalRecordListItem }) {
  return (
    <>
      <div className="dm-card__head">
        <span className="num">#{record.medical_record_id}</span>
        <RecordTypeBadge type={record.record_type} />
      </div>
      <CompactText className="dm-card__name" value={record.patient_name} />
      <div className="dm-card__meta num">{record.patient_phone}</div>
      <CardFooter record={record} />
    </>
  );
}

/**
 * Thẻ bệnh án của bảng cột (`RecordCard`, spec B mục 8.6). Bấm thẻ → màn chi tiết. Nút "Tiếp nhận",
 * "Hoàn tất" khi có trong `allowed_actions`; menu "⋯" luôn có "Mở" (đường cho bàn phím), thêm "Thêm phiên
 * khám", "Huỷ" khi có. Kéo được (HTML5 gốc) khi bảng báo có ít nhất một cột đích đang hiện; kéo thả chỉ là đường tắt của các
 * nút. `busy`: hồ sơ đang chờ API, thẻ mờ đi, không bấm và không kéo được.
 */
export function RecordCard({
  record,
  busy,
  draggable,
  onAction,
  onDragStart,
  onDragEnd,
}: {
  record: MedicalRecordListItem;
  busy: boolean;
  /** Bảng báo thẻ có ít nhất một cột đích đang hiện (spec B, mục 8.6). */
  draggable: boolean;
  onAction: (action: RecordCardAction, record: MedicalRecordListItem) => void;
  onDragStart: (record: MedicalRecordListItem) => void;
  onDragEnd: () => void;
}) {
  const id = record.medical_record_id;
  const allowed = record.allowed_actions;
  const menu: MenuProps = {
    items: [
      { key: 'open', label: 'Mở' },
      ...(allowed.includes('add_visit')
        ? [{ key: 'add_visit', label: MEDICAL_RECORD_ACTION_LABELS.add_visit }]
        : []),
      ...(allowed.includes('cancel')
        ? [{ key: 'cancel', label: MEDICAL_RECORD_ACTION_LABELS.cancel, danger: true }]
        : []),
    ],
    onClick: ({ key }) => onAction(key as RecordCardAction, record),
  };
  const classes = ['dm-card', busy && 'dm-card--busy'].filter(Boolean).join(' ');

  return (
    <article
      className={classes}
      aria-label={`Bệnh án #${id}`}
      aria-busy={busy}
      tabIndex={busy ? -1 : 0}
      onKeyDown={(event) => {
        if (!busy && event.key === 'Enter' && event.currentTarget === event.target) {
          onAction('open', record);
        }
      }}
      draggable={!busy && draggable}
      onClick={() => {
        if (!busy) onAction('open', record);
      }}
      onDragStart={(event) => {
        // Firefox chỉ bắt đầu kéo khi có dữ liệu; cột đích đọc thẻ từ state của bảng, không từ dataTransfer.
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(id));
        onDragStart(record);
      }}
      onDragEnd={onDragEnd}
    >
      <RecordCardSummary record={record} />
      {/* Bấm nút hay menu (kể cả menu render ở body) không mở màn chi tiết. */}
      <div className="dm-card__actions" onClick={(event) => event.stopPropagation()}>
        {busy && <Spin size="small" />}
        {allowed.includes('add_visit') && (
          <Button size="small" disabled={busy} onClick={() => onAction('add_visit', record)}>
            {MEDICAL_RECORD_ACTION_LABELS.add_visit}
          </Button>
        )}
        {PRIMARY_ACTIONS.filter((action) => allowed.includes(action)).map((action) => (
          <Button
            key={action}
            size="small"
            type="primary"
            disabled={busy}
            onClick={() => onAction(action, record)}
          >
            {MEDICAL_RECORD_ACTION_LABELS[action]}
          </Button>
        ))}
        <Dropdown trigger={['click']} disabled={busy} menu={menu}>
          <Button
            size="small"
            type="text"
            icon={<EllipsisOutlined />}
            aria-label={`Thao tác khác với bệnh án #${id}`}
          />
        </Dropdown>
      </div>
    </article>
  );
}
