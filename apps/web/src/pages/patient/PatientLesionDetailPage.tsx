import {
  LESION_MILESTONES,
  LESION_MILESTONE_LABELS,
  LESION_PATHS,
  groupPhotosByMilestone,
  isRecordActiveForLesions,
  type LesionEpisodeData,
  type LesionLocationData,
  type LesionPhotoListItem,
} from '@drmayday/shared';
import { Alert, Button, Empty, Skeleton, Space, Typography } from 'antd';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  useEpisodeLocations,
  useLesionEpisode,
  useLocationPhotos,
} from '../../clinical/lesions-api';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';
import { LesionPhotoCard } from '../clinical/LesionPanel';
import { NotFoundPage } from '../NotFoundPage';
import { LesionContextSummary } from './LesionContextFields';
import { LesionDeleteButton } from './LesionDeleteButton';
import { LesionEntryForm } from './LesionEntryForm';
import { LesionPhotoForm } from './LesionPhotoForm';

function LesionLocation({
  location,
  episode,
  editable,
}: {
  location: LesionLocationData;
  episode: LesionEpisodeData;
  editable: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [photoForm, setPhotoForm] = useState<{ photo?: LesionPhotoListItem } | null>(null);
  const id = location.lesion_location_id;
  const photos = useLocationPhotos(id);
  const groups = groupPhotosByMilestone(photos.data ?? []);
  const close = () => setEditing(false);
  return (
    <Panel title={location.body_part}>
      <LesionContextSummary data={location} />
      {editable && (
        <Space wrap style={{ marginBottom: 12 }}>
          <Button type="primary" size="small" onClick={() => setPhotoForm({})}>
            Thêm ảnh
          </Button>
          <Button size="small" onClick={() => setEditing(true)}>
            Sửa vị trí
          </Button>
          <LesionDeleteButton
            label="Xoá vị trí"
            path={LESION_PATHS.location(id)}
            description="Thao tác này cũng xoá các mục ảnh tổn thương của vị trí."
          />
        </Space>
      )}
      <QueryErrorAlert error={photos.error} />
      {photos.isError && <Button onClick={() => void photos.refetch()}>Thử lại tải ảnh</Button>}
      {photos.isPending && <Skeleton active />}
      {photos.data?.length === 0 && <Empty description="Vị trí này chưa có ảnh" />}
      {LESION_MILESTONES.filter((milestone) => groups[milestone].length).map((milestone) => (
        <section key={milestone}>
          <Typography.Title level={5}>{LESION_MILESTONE_LABELS[milestone]}</Typography.Title>
          <Space size="large" wrap align="start">
            {groups[milestone].map((photo) => (
              <LesionPhotoCard
                key={photo.photo_id}
                photo={photo}
                actions={
                  editable && (
                    <Space wrap>
                      <Button size="small" onClick={() => setPhotoForm({ photo })}>
                        Sửa ảnh
                      </Button>
                      <LesionDeleteButton
                        label="Xoá ảnh"
                        path={LESION_PATHS.photo(photo.photo_id)}
                        description="Ảnh gốc vẫn còn trong kho ảnh."
                      />
                    </Space>
                  )
                }
              />
            ))}
          </Space>
        </section>
      ))}
      {editable && editing && (
        <LesionEntryForm
          kind="location"
          episodeId={episode.episode_id}
          current={location}
          onClose={close}
          onSaved={close}
        />
      )}
      {editable && photoForm && (
        <LesionPhotoForm
          episodeId={episode.episode_id}
          locationId={id}
          recordId={episode.medical_record_id}
          clinical={episode.record_source === 'clinical'}
          photo={photoForm.photo}
          onClose={() => setPhotoForm(null)}
        />
      )}
    </Panel>
  );
}

function EpisodeDetail({ episode }: { episode: LesionEpisodeData }) {
  const navigate = useNavigate();
  const id = episode.episode_id;
  const locations = useEpisodeLocations(id);
  const editable = Boolean(
    episode.record_status && isRecordActiveForLesions(episode.record_status),
  );
  const [form, setForm] = useState<'episode' | 'location' | null>(null);
  const close = () => setForm(null);
  return (
    <>
      <Panel title="Thông tin đợt tổn thương">
        {episode.record_source === 'clinical' ? (
          <Link to={`/medical-records/${episode.medical_record_id}`}>
            Bệnh án #{episode.medical_record_id}
          </Link>
        ) : (
          <Typography.Text>Bệnh án #{episode.medical_record_id}</Typography.Text>
        )}
        {episode.description && (
          <Typography.Paragraph style={{ whiteSpace: 'pre-wrap' }}>
            {episode.description}
          </Typography.Paragraph>
        )}
        <LesionContextSummary data={episode} />
        {episode.record_status && !editable && (
          <Alert showIcon title="Bệnh án đã đóng. Bạn có thể xem lại đợt tổn thương và ảnh." />
        )}
        {editable && (
          <Space wrap style={{ marginTop: 12 }}>
            <Button type="primary" size="small" onClick={() => setForm('location')}>
              Thêm vị trí
            </Button>
            <Button size="small" onClick={() => setForm('episode')}>
              Sửa đợt
            </Button>
            <LesionDeleteButton
              label="Xoá đợt"
              path={LESION_PATHS.episode(id)}
              description="Thao tác này cũng xoá các vị trí và mục ảnh tổn thương của đợt."
              onDeleted={() => navigate('/lesions', { replace: true })}
            />
          </Space>
        )}
      </Panel>
      <Typography.Title level={2} style={{ margin: 0, fontSize: 18 }}>
        Vị trí tổn thương
      </Typography.Title>
      <QueryErrorAlert error={locations.error} />
      {locations.isError && (
        <div>
          <Button onClick={() => void locations.refetch()}>Thử lại tải vị trí</Button>
        </div>
      )}
      {locations.isPending && (
        <Panel>
          <Skeleton active />
        </Panel>
      )}
      {locations.data?.length === 0 && (
        <Panel>
          <Empty description="Chưa có vị trí tổn thương" />
        </Panel>
      )}
      {locations.data?.map((location) => (
        <LesionLocation
          key={location.lesion_location_id}
          location={location}
          episode={episode}
          editable={editable}
        />
      ))}
      {editable && form === 'episode' && (
        <LesionEntryForm kind="episode" current={episode} onClose={close} onSaved={close} />
      )}
      {editable && form === 'location' && (
        <LesionEntryForm kind="location" episodeId={id} onClose={close} onSaved={close} />
      )}
    </>
  );
}

function LesionDetailLoader({ id }: { id: string }) {
  const episode = useLesionEpisode(id);
  return (
    <Page
      title={episode.data?.name ?? 'Đợt tổn thương'}
      back={{ to: '/lesions', label: 'Tổn thương da' }}
    >
      {episode.isPending && (
        <Panel>
          <Skeleton active />
        </Panel>
      )}
      {episode.isError && (
        <Panel>
          <QueryErrorAlert error={episode.error} />
          <Button onClick={() => void episode.refetch()}>Thử lại</Button>
        </Panel>
      )}
      {episode.data && <EpisodeDetail key={id} episode={episode.data} />}
    </Page>
  );
}

export function PatientLesionDetailPage() {
  const { id } = useParams();
  return id ? <LesionDetailLoader id={id} /> : <NotFoundPage />;
}
