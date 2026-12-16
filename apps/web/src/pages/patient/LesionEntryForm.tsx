import {
  BODY_PART_MAX_LENGTH,
  LESION_NAME_MAX_LENGTH,
  LESION_PATHS,
  RECORD_TYPE_LABELS,
  buildContextInput,
  buildContextPatch,
  emptyContextValues,
  formatLesionDateTime,
  textOrNull,
  toContextValues,
  validateContext,
  type ContextFormValues,
  type LesionEpisodeData,
  type LesionLocationData,
  type MedicalRecordHistoryItem,
} from '@drmayday/shared';
import { Form, Input, Modal, Select } from 'antd';
import { useId, useState } from 'react';
import { apiClient } from '../../api';
import { useLesionMutation } from '../../clinical/lesions-api';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { LesionContextFields } from './LesionContextFields';

type EntryProps = (
  | { kind: 'episode'; current?: LesionEpisodeData; records?: MedicalRecordHistoryItem[] }
  | { kind: 'location'; current?: LesionLocationData; episodeId: string }
) & {
  onClose: () => void;
  onSaved: (id: string) => void;
};
type EntryValues = ContextFormValues & {
  name: string;
  description: string;
  medical_record_id: string;
};

async function saveEntry(entry: EntryProps, values: EntryValues) {
  if (entry.kind === 'episode') {
    const name = values.name.trim();
    const description = textOrNull(values.description);
    const saved = entry.current
      ? await apiClient.patch<LesionEpisodeData>(LESION_PATHS.episode(entry.current.episode_id), {
          name,
          description,
          ...buildContextPatch(values),
        })
      : await apiClient.post<LesionEpisodeData>(LESION_PATHS.episodes, {
          name,
          description: description ?? undefined,
          medical_record_id: values.medical_record_id,
          record_source: 'clinical',
          ...buildContextInput(values),
        });
    return saved.episode_id;
  }

  const body_part = values.name.trim();
  const saved = entry.current
    ? await apiClient.patch<LesionLocationData>(
        LESION_PATHS.location(entry.current.lesion_location_id),
        {
          body_part,
          ...buildContextPatch(values),
        },
      )
    : await apiClient.post<LesionLocationData>(LESION_PATHS.locations, {
        body_part,
        episode_id: entry.episodeId,
        ...buildContextInput(values),
      });
  return saved.lesion_location_id;
}

export function LesionEntryForm(props: EntryProps) {
  const [form] = Form.useForm<EntryValues>();
  const formId = useId();
  const save = useLesionMutation((values: EntryValues) => saveEntry(props, values));
  const { current, kind } = props;
  const episode = kind === 'episode';
  const editing = Boolean(current);
  const records = episode ? (props.records ?? []) : [];
  const title = episode
    ? editing
      ? 'Sửa đợt tổn thương'
      : 'Ghi đợt tổn thương'
    : editing
      ? 'Sửa vị trí'
      : 'Thêm vị trí';
  const [initial] = useState(() => ({
    ...(current
      ? toContextValues(current)
      : emptyContextValues(episode ? formatLesionDateTime(new Date()) : '')),
    name: current && ('name' in current ? current.name : current.body_part),
    description: current && 'description' in current ? (current.description ?? '') : '',
    medical_record_id: records.length === 1 ? String(records[0].medical_record_id) : undefined,
  }));

  async function submit(values: EntryValues) {
    const errors = validateContext(values);
    form.setFields(
      (['occurred_at', 'medication_taken_ago'] as const).map((name) => ({
        name,
        errors: errors[name] ? [errors[name]] : [],
      })),
    );
    if (Object.keys(errors).length) return;
    try {
      props.onSaved(await save.mutateAsync(values));
    } catch {
      // Hiện lỗi từ mutation và giữ lại các trường đang nhập.
    }
  }

  return (
    <Modal
      open
      title={title}
      onCancel={props.onClose}
      closable={!save.isPending}
      keyboard={!save.isPending}
      mask={{ closable: !save.isPending }}
      cancelButtonProps={{ disabled: save.isPending }}
      okButtonProps={{ htmlType: 'submit', form: formId }}
      okText="Lưu"
      cancelText="Huỷ"
      confirmLoading={save.isPending}
    >
      <QueryErrorAlert error={save.error} />
      <Form
        id={formId}
        name={formId}
        form={form}
        layout="vertical"
        initialValues={initial}
        onFinish={submit}
        disabled={save.isPending}
      >
        {episode && !editing && (
          <Form.Item
            label="Bệnh án"
            name="medical_record_id"
            rules={[{ required: true, message: 'Vui lòng chọn bệnh án' }]}
          >
            <Select
              options={records.map((record) => ({
                value: String(record.medical_record_id),
                label: `#${record.medical_record_id} · ${RECORD_TYPE_LABELS[record.record_type]}`,
              }))}
            />
          </Form.Item>
        )}
        <Form.Item
          name="name"
          label={episode ? 'Tên đợt tổn thương' : 'Vị trí trên cơ thể'}
          rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập thông tin' }]}
        >
          <Input maxLength={episode ? LESION_NAME_MAX_LENGTH : BODY_PART_MAX_LENGTH} />
        </Form.Item>
        {episode && (
          <Form.Item label="Mô tả" name="description">
            <Input.TextArea />
          </Form.Item>
        )}
        <LesionContextFields />
      </Form>
    </Modal>
  );
}
