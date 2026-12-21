import { formatDisplayLesionDateTime, isRecordActiveForLesions } from '@drmayday/shared';
import { Button, Space, Typography } from 'antd';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMyLesionEpisodes } from '../../clinical/lesions-api';
import { usePatientHistory } from '../../clinical/medical-records-api';
import { ItemList } from '../../components/ItemList';
import { CompactText } from '../../components/crud/CompactText';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';
import { LesionEntryForm } from './LesionEntryForm';
import { usePatientUserId } from './patient-session';

export function PatientLesionsPage() {
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const episodes = useMyLesionEpisodes();
  const history = usePatientHistory(usePatientUserId());
  const activeRecords = history.data?.filter((record) => isRecordActiveForLesions(record.status));
  return (
    <Page
      title="Nhật ký tổn thương da"
      actions={
        activeRecords &&
        activeRecords.length > 0 && (
          <Button type="primary" onClick={() => setCreating(true)}>
            Ghi đợt tổn thương
          </Button>
        )
      }
    >
      {history.isError && (
        <Panel>
          <QueryErrorAlert error={history.error} />
          <Button onClick={() => void history.refetch()}>Thử lại tải bệnh án</Button>
        </Panel>
      )}
      {activeRecords?.length === 0 && (
        <Panel>
          <Space wrap>
            <span>Bạn cần có bệnh án chưa đóng để ghi đợt tổn thương.</span>
            <Link to="/medical-records/new">Tạo bệnh án</Link>
          </Space>
        </Panel>
      )}
      <Panel title="Các đợt tổn thương">
        <QueryErrorAlert error={episodes.error} />
        {episodes.isError && <Button onClick={() => void episodes.refetch()}>Thử lại</Button>}
        {(episodes.isPending || episodes.data) && (
          <ItemList
            items={episodes.data ?? []}
            loading={episodes.isPending}
            rowKey={(episode) => episode.episode_id}
            emptyText="Bạn chưa ghi đợt tổn thương nào"
            renderItem={(episode) => (
              <Space
                orientation="vertical"
                size={0}
                style={{ minWidth: 0, overflowWrap: 'anywhere' }}
              >
                <Link to={`/lesions/${encodeURIComponent(episode.episode_id)}`}>
                  {episode.name}
                </Link>
                <Typography.Text type="secondary">
                  Bệnh án #{episode.medical_record_id}
                  {episode.occurred_at && ` · ${formatDisplayLesionDateTime(episode.occurred_at)}`}
                </Typography.Text>
                {episode.description && <CompactText value={episode.description} />}
              </Space>
            )}
          />
        )}
      </Panel>
      {creating && (
        <LesionEntryForm
          kind="episode"
          records={activeRecords}
          onClose={() => setCreating(false)}
          onSaved={(id) => navigate(`/lesions/${encodeURIComponent(id)}`)}
        />
      )}
    </Page>
  );
}
