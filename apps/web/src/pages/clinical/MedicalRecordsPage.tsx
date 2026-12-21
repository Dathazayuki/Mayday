import { AppstoreOutlined, PlusOutlined, TableOutlined } from '@ant-design/icons';
import { RECORD_TYPES, type RecordType } from '@drmayday/shared';
import { Button, Checkbox, Segmented, Select, Switch } from 'antd';
import { useState } from 'react';
import { useAuth } from '../../auth/useAuth';
import { RECORD_TYPE_SHORT_LABELS } from '../../clinical/record-type-labels';
import { recordsFilter, useRecordsView, type RecordsMode } from '../../clinical/records-view';
import { Page } from '../../layout/Page';
import { Panel, PanelToolbar } from '../../layout/Panel';
import { CreateRecordModal, PatientSearchSelect } from './records/CreateRecordModal';
import { RecordBoard } from './records/RecordBoard';
import { RecordTable } from './records/RecordTable';
import './record-filters.css';

const ALL_TYPES = 'all';

const TYPE_OPTIONS = [
  { value: ALL_TYPES, label: 'Tất cả loại bệnh án' },
  ...RECORD_TYPES.map((type) => ({ value: type, label: RECORD_TYPE_SHORT_LABELS[type] })),
];

const MODE_OPTIONS = [
  { value: 'board' as const, label: 'Cột', icon: <AppstoreOutlined aria-hidden /> },
  { value: 'table' as const, label: 'Bảng', icon: <TableOutlined aria-hidden /> },
];

/** Loại và trạng thái lưu trên URL. Thông tin bệnh nhân chỉ giữ trong bộ nhớ. */
export function MedicalRecordsPage() {
  const { user } = useAuth();
  const [view, updateView] = useRecordsView();
  const [patientId, setPatientId] = useState<number>();
  const [showCancelled, setShowCancelled] = useState(false);
  const [creating, setCreating] = useState(false);
  const filter = {
    ...recordsFilter(view, user ? Number(user.user_id) : undefined),
    patient_id: patientId,
  };

  return (
    <Page
      title="Bệnh án"
      actions={
        <>
          <Segmented<RecordsMode>
            aria-label="Chế độ xem"
            options={MODE_OPTIONS}
            value={view.mode}
            onChange={(mode) => updateView({ mode })}
          />
          <Button
            type="primary"
            icon={<PlusOutlined aria-hidden />}
            onClick={() => setCreating(true)}
          >
            Tạo bệnh án
          </Button>
        </>
      }
    >
      <Panel flush className="dm-records">
        <PanelToolbar>
          <PatientSearchSelect
            allowClear
            className="dm-records__patient"
            aria-label="Lọc bệnh án theo bệnh nhân"
            placeholder="Tên hoặc số điện thoại"
            value={patientId}
            onChange={setPatientId}
          />
          <Select<RecordType | typeof ALL_TYPES>
            className="dm-records__type"
            aria-label="Lọc theo loại bệnh án"
            options={TYPE_OPTIONS}
            value={view.type ?? ALL_TYPES}
            onChange={(type) => updateView({ type: type === ALL_TYPES ? undefined : type })}
          />
          <Checkbox
            checked={view.mine}
            onChange={(event) => updateView({ mine: event.target.checked })}
          >
            Tôi phụ trách
          </Checkbox>
          {view.mode === 'board' && (
            <label className="dm-switch-label">
              <Switch
                size="small"
                aria-label="Hiện bệnh án đã huỷ"
                checked={showCancelled}
                onChange={setShowCancelled}
              />
              Hiện bệnh án đã huỷ
            </label>
          )}
        </PanelToolbar>
        {view.mode === 'board' ? (
          <RecordBoard filter={filter} showCancelled={showCancelled} />
        ) : (
          // Đổi bộ lọc thì dựng lại bảng để về trang 1.
          <RecordTable
            key={`${view.type ?? ALL_TYPES}-${view.mine}-${patientId ?? ''}`}
            filter={filter}
            status={view.status}
            onStatusChange={(status) => updateView({ status })}
          />
        )}
      </Panel>
      <CreateRecordModal open={creating} onClose={() => setCreating(false)} />
    </Page>
  );
}
