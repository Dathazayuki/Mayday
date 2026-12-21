import { AAS7_MAX, VISIT_CHRONIC_FIELDS } from '@drmayday/shared';
import { Form, Input } from 'antd';
import './visit-aas7.css';

const scoreField = VISIT_CHRONIC_FIELDS.find(({ key }) => key === 'aas7_score')!;

// Giữ nguyên chuỗi không hợp lệ để người nhập sửa, tránh tự làm tròn hoặc ép về giới hạn khi rời ô.
function parseScore(raw: string) {
  const text = raw.trim();
  if (text === '') return null;
  const score = Number(text);
  return /^\d+$/.test(text) && score <= AAS7_MAX ? score : raw;
}

export function VisitAas7Field({ required = false }: { required?: boolean }) {
  return (
    <div className="dm-visit-aas7">
      <Form.Item
        name={['chronic', scoreField.key]}
        label={scoreField.label}
        getValueProps={(value) => ({ value: value ?? '' })}
        normalize={parseScore}
        rules={[
          {
            type: 'integer',
            min: 0,
            max: AAS7_MAX,
            required,
            message: `Nhập số nguyên từ 0 đến ${AAS7_MAX}`,
          },
        ]}
        extra={`Số nguyên từ 0 đến ${AAS7_MAX}.${required ? '' : ' Để trống nếu chưa chấm.'}`}
      >
        <Input inputMode="numeric" autoComplete="off" placeholder="Chưa chấm" />
      </Form.Item>
    </div>
  );
}
