import {
  LESION_CONTEXT_TAG_SUGGESTIONS,
  MEDICATION_NAME_MAX_LENGTH,
  MEDICATION_UNITS,
  MEDICATION_UNIT_LABELS,
  describeMedication,
  formatDisplayLesionDateTime,
  parseContextTags,
  type LesionContextData,
} from '@drmayday/shared';
import { Descriptions, Form, Input, Select } from 'antd';

export function LesionDateTimeField({ name, label }: { name: string; label: string }) {
  return (
    <Form.Item
      name={name}
      label={label}
      getValueProps={(value: string | undefined) => ({ value: value?.replace(' ', 'T') ?? '' })}
      normalize={(value: string) => {
        const date = value.replace('T', ' ');
        return date.length === 16 ? `${date}:00` : date;
      }}
    >
      <Input type="datetime-local" step={1} />
    </Form.Item>
  );
}

export function LesionContextFields() {
  return (
    <>
      <LesionDateTimeField name="occurred_at" label="Thời điểm xuất hiện" />
      <Form.Item name="tags" label="Bối cảnh" extra="Chọn gợi ý hoặc nhập bối cảnh rồi nhấn Enter.">
        <Select mode="tags" options={LESION_CONTEXT_TAG_SUGGESTIONS.map((value) => ({ value }))} />
      </Form.Item>
      <Form.Item name="context_other" label="Bối cảnh khác">
        <Input.TextArea />
      </Form.Item>
      <Form.Item name="medication_name" label="Thuốc đã dùng">
        <Input maxLength={MEDICATION_NAME_MAX_LENGTH} />
      </Form.Item>
      <Form.Item name="medication_taken_ago" label="Thời gian từ khi dùng thuốc">
        <Input inputMode="numeric" />
      </Form.Item>
      <Form.Item
        name="medication_unit"
        label="Đơn vị thời gian"
        normalize={(value) => value ?? null}
      >
        <Select
          allowClear
          options={MEDICATION_UNITS.map((value) => ({
            value,
            label: MEDICATION_UNIT_LABELS[value],
          }))}
        />
      </Form.Item>
    </>
  );
}

export function LesionContextSummary({ data }: { data: LesionContextData }) {
  const rows = [
    {
      key: 'time',
      label: 'Xuất hiện lúc',
      children: data.occurred_at && formatDisplayLesionDateTime(data.occurred_at),
    },
    {
      key: 'tags',
      label: 'Bối cảnh',
      children: data.context_tags && parseContextTags(data.context_tags)?.join(', '),
    },
    { key: 'other', label: 'Bối cảnh khác', children: data.context_other },
    { key: 'medication', label: 'Thuốc đã dùng', children: describeMedication(data) },
  ].filter((row) => row.children);
  return rows.length ? <Descriptions size="small" column={{ xs: 1, sm: 2 }} items={rows} /> : null;
}
