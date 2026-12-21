import { RightOutlined, SearchOutlined } from '@ant-design/icons';
import {
  MEDICAL_RECORD_STATUS_LABELS,
  RECORD_TYPE_LABELS,
  type MedicalRecordHistoryItem,
} from '@drmayday/shared';
import { Button, Input, Select } from 'antd';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { usePatientHistory } from '../../clinical/medical-records-api';
import { MedicalRecordStatusTag } from '../../clinical/status';
import { ItemList } from '../../components/ItemList';
import { CompactText } from '../../components/crud/CompactText';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';
import { firstVisitText, formatDate } from '../../lib/format-date';
import { usePatientUserId } from './patient-session';
import './patient-records.css';

function visitDate(record: MedicalRecordHistoryItem) {
  return record.last_visit_date
    ? formatDate(record.last_visit_date)
    : firstVisitText(record.first_visit_at);
}

function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('đ', 'd');
}

export function PatientRecordList({ recent = false }: { recent?: boolean }) {
  const history = usePatientHistory(usePatientUserId());
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string>();
  const query = normalize(search.trim());
  const records = history.data ?? [];
  const filtered = recent
    ? records.slice(0, 3)
    : records.filter((record) => {
        if (status && record.status !== status) return false;
        return (
          !query ||
          normalize(
            [
              '#' + record.medical_record_id,
              RECORD_TYPE_LABELS[record.record_type],
              visitDate(record),
              record.instructions,
            ].join(' '),
          ).includes(query)
        );
      });
  return (
    <Panel
      className="dm-patient-records"
      title={recent ? 'Bệnh án gần đây' : undefined}
      extra={recent && <Link to="/medical-records">Xem tất cả</Link>}
    >
      <QueryErrorAlert error={history.error} />
      {history.isError && <Button onClick={() => void history.refetch()}>Thử lại</Button>}
      {!recent && records.length > 0 && (
        <div className="dm-history-filters">
          <Input
            prefix={<SearchOutlined />}
            placeholder="Tìm theo mã, loại bệnh án, ngày khám hoặc dặn dò"
            aria-label="Tìm bệnh án"
            allowClear
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Select
            aria-label="Lọc theo trạng thái"
            placeholder="Tất cả trạng thái"
            allowClear
            value={status}
            onChange={setStatus}
            options={Object.entries(MEDICAL_RECORD_STATUS_LABELS).map(([value, label]) => ({
              value,
              label,
            }))}
          />
          <span role="status">{filtered.length} bệnh án</span>
        </div>
      )}
      {(history.isPending || history.data) && (
        <ItemList
          items={filtered}
          loading={history.isPending}
          rowKey={(record) => record.medical_record_id}
          emptyText={records.length ? 'Không tìm thấy bệnh án phù hợp' : 'Bạn chưa có bệnh án nào'}
          renderItem={(record) => (
            <div className="dm-patient-record">
              <Link
                aria-label={`Bệnh án #${record.medical_record_id}`}
                to={`/medical-records/${record.medical_record_id}`}
              >
                <strong>Bệnh án #{record.medical_record_id}</strong>
                <span>{RECORD_TYPE_LABELS[record.record_type]}</span>
                <span>
                  {record.last_visit_date ? 'Khám gần nhất ' : ''}
                  {visitDate(record)}
                </span>
                <MedicalRecordStatusTag status={record.status} />
                <RightOutlined aria-hidden />
              </Link>
              {record.instructions && (
                <div className="dm-patient-instructions">
                  <strong>Dặn dò</strong>
                  <CompactText value={record.instructions} />
                </div>
              )}
            </div>
          )}
        />
      )}
    </Panel>
  );
}

export function PatientRecordsPage() {
  const navigate = useNavigate();
  return (
    <Page
      title="Bệnh án của tôi"
      actions={
        <Button type="primary" onClick={() => navigate('/medical-records/new')}>
          Tạo bệnh án mới
        </Button>
      }
    >
      <PatientRecordList />
    </Page>
  );
}
