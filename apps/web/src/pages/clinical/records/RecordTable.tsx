import {
  LIMIT_DEFAULT,
  MEDICAL_RECORD_STATUS_LABELS,
  MEDICAL_RECORD_STATUSES,
  PAGE_DEFAULT,
  type MedicalRecordCountsQuery,
  type MedicalRecordListItem,
  type MedicalRecordStatus,
  type MedicalRecordStatusCounts,
} from '@drmayday/shared';
import { useId, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router';
import { useMedicalRecords, useStatusCounts } from '../../../clinical/medical-records-api';
import { RecordTypeBadge } from '../../../clinical/record-type';
import { MedicalRecordStatusTag } from '../../../clinical/status';
import { CompactText } from '../../../components/crud/CompactText';
import { EntityTable } from '../../../components/crud/EntityTable';
import { QueryErrorAlert } from '../../../components/crud/QueryErrorAlert';
import { usePageClamp } from '../../../components/crud/use-page-clamp';
import { EMPTY_VALUE, firstVisitText, formatDate } from '../../../lib/format-date';
import './record-table.css';

const ALL = 'all';
const TABS: { key: typeof ALL | MedicalRecordStatus; label: string }[] = [
  { key: ALL, label: 'Tất cả' },
  ...MEDICAL_RECORD_STATUSES.map((status) => ({
    key: status,
    label: MEDICAL_RECORD_STATUS_LABELS[status],
  })),
];

function countOf(
  key: typeof ALL | MedicalRecordStatus,
  counts: MedicalRecordStatusCounts | undefined,
): number | undefined {
  if (!counts) return undefined;
  if (key !== ALL) return counts[key];
  return Object.values(counts).reduce((sum, count) => sum + count, 0);
}

/** Giữ đủ sáu trạng thái khi xuống dòng. Phím mũi tên để di chuyển, Enter/Space để lọc. */
function focusTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
  const last = TABS.length - 1;
  const next: Record<string, number> = {
    ArrowRight: index === last ? 0 : index + 1,
    ArrowLeft: index === 0 ? last : index - 1,
    Home: 0,
    End: last,
  };
  if (!Object.hasOwn(next, event.key)) return;
  event.preventDefault();
  const buttons = event.currentTarget.parentElement?.querySelectorAll('button');
  buttons?.[next[event.key]]?.focus();
}

export function RecordTable({
  filter,
  status,
  onStatusChange,
}: {
  filter: MedicalRecordCountsQuery;
  status: MedicalRecordStatus | undefined;
  onStatusChange: (status: MedicalRecordStatus | undefined) => void;
}) {
  const navigate = useNavigate();
  const id = useId();
  const [page, setPage] = useState(PAGE_DEFAULT);
  const [limit, setLimit] = useState(LIMIT_DEFAULT);
  const counts = useStatusCounts(filter);
  const { data, error, isPending, isPlaceholderData } = useMedicalRecords({
    ...filter,
    status,
    page,
    limit,
  });

  usePageClamp({ data, isPlaceholderData, page, limit, setPage });

  return (
    <>
      <div className="dm-records-tabs" role="tablist" aria-label="Trạng thái bệnh án">
        {TABS.map(({ key, label }, index) => {
          const active = key === (status ?? ALL);
          const count = countOf(key, counts.data);
          return (
            <button
              key={key}
              id={`${id}-${key}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={id}
              tabIndex={active ? 0 : -1}
              onKeyDown={(event) => focusTab(event, index)}
              onClick={() => {
                if (active) return;
                setPage(PAGE_DEFAULT);
                onStatusChange(key === ALL ? undefined : key);
              }}
            >
              {label} {count !== undefined && <span className="num">({count})</span>}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={id} aria-labelledby={`${id}-${status ?? ALL}`}>
        <QueryErrorAlert error={error ?? counts.error} />
        <EntityTable<MedicalRecordListItem>
          rowKey="medical_record_id"
          data={data?.items}
          loading={isPending || isPlaceholderData}
          emptyText="Không có bệnh án phù hợp"
          onRowClick={(row) => navigate(`/medical-records/${row.medical_record_id}`)}
          pagination={{
            current: page,
            pageSize: limit,
            total: data?.total ?? 0,
            showSizeChanger: true,
            onChange: (nextPage, nextLimit) => {
              setPage(nextPage);
              setLimit(nextLimit);
            },
          }}
          columns={[
            {
              title: 'Mã / loại',
              dataIndex: 'medical_record_id',
              width: '11%',
              render: (value: number, row) => (
                <div className="dm-record-cell">
                  <span className="num">#{value}</span>
                  <RecordTypeBadge type={row.record_type} />
                </div>
              ),
            },
            {
              title: 'Bệnh nhân',
              key: 'patient',
              width: '19%',
              render: (_: unknown, row: MedicalRecordListItem) => (
                <div className="dm-record-cell">
                  <CompactText className="dm-cell-title" value={row.patient_name} />
                  <span className="num dm-record-cell__phone">{row.patient_phone}</span>
                </div>
              ),
            },
            {
              title: 'Trạng thái',
              dataIndex: 'status',
              width: '15%',
              render: (value: MedicalRecordStatus) => <MedicalRecordStatusTag status={value} />,
            },
            {
              title: 'Bác sĩ phụ trách',
              dataIndex: 'assigned_doctor_name',
              width: '15%',
              render: (value: string | null) => <CompactText value={value} />,
            },
            {
              title: 'Khám lần đầu',
              dataIndex: 'first_visit_at',
              render: (value: string | null) => firstVisitText(value),
            },
            {
              title: 'Lần khám gần nhất',
              key: 'last_visit',
              render: (_: unknown, row: MedicalRecordListItem) =>
                row.last_visit_date
                  ? `${formatDate(row.last_visit_date)} · lần ${row.visit_count}`
                  : EMPTY_VALUE,
            },
            {
              title: 'Hẹn tái khám',
              dataIndex: 'next_appointment_date',
              render: (value: string | null) => (value ? formatDate(value) : EMPTY_VALUE),
            },
          ]}
        />
      </div>
    </>
  );
}
