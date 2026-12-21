import {
  CAREER_OPTIONS,
  FIELD_LIMITS,
  isValidIsoDate,
  isValidVietnamPhone,
  isValidYearOfBirth,
  type PatientEditableField,
} from '@drmayday/shared';
import { Form, Input, InputNumber, Select } from 'antd';
import './patient-fields.css';
import { PATIENT_FIELD_LABELS } from './profile-form';

/** Trường văn bản của bệnh nhân (theo thứ tự hiển thị), kèm quy tắc kiểm tra riêng nếu có. */
const FIELD_GROUPS: {
  title: string;
  fields: {
    name: Exclude<PatientEditableField, 'year_of_birth' | 'career' | 'ethnic'>;
    label: string;
    maxLength?: number;
    validate?: (value: string) => boolean;
    invalidMessage?: string;
  }[];
}[] = [
  {
    title: 'Địa chỉ',
    fields: [
      {
        name: 'hamlet_address',
        label: PATIENT_FIELD_LABELS.hamlet_address,
        maxLength: FIELD_LIMITS.hamlet_address,
      },
      {
        name: 'commune_address',
        label: PATIENT_FIELD_LABELS.commune_address,
        maxLength: FIELD_LIMITS.commune_address,
      },
      {
        name: 'city_address',
        label: PATIENT_FIELD_LABELS.city_address,
        maxLength: FIELD_LIMITS.city_address,
      },
    ],
  },
  {
    title: 'Bảo hiểm y tế',
    fields: [
      {
        name: 'health_insurance_number',
        label: PATIENT_FIELD_LABELS.health_insurance_number,
        maxLength: FIELD_LIMITS.health_insurance_number,
      },
      {
        name: 'health_insurance_validate',
        label: PATIENT_FIELD_LABELS.health_insurance_validate,
        validate: isValidIsoDate,
        invalidMessage: 'Ngày không đúng định dạng YYYY-MM-DD',
      },
    ],
  },
  {
    title: 'Liên hệ người thân',
    fields: [
      {
        name: 'next_of_kin_name',
        label: PATIENT_FIELD_LABELS.next_of_kin_name,
        maxLength: FIELD_LIMITS.next_of_kin_name,
      },
      {
        name: 'next_of_kin_phone',
        label: PATIENT_FIELD_LABELS.next_of_kin_phone,
        validate: isValidVietnamPhone,
        invalidMessage: 'Số điện thoại không đúng định dạng (VD: 0912345678)',
      },
    ],
  },
];

/** Các trường hồ sơ bệnh nhân có thể sửa: dùng chung cho trang hồ sơ và form tạo bệnh nhân. */
export function PatientEditableFields() {
  return (
    <>
      <fieldset className="dm-field-group">
        <legend>Thông tin bổ sung</legend>
        <div className="dm-fields">
          <Form.Item
            label={PATIENT_FIELD_LABELS.year_of_birth}
            name="year_of_birth"
            rules={[
              {
                validator: (_, value: number | null | undefined) =>
                  value == null || isValidYearOfBirth(value)
                    ? Promise.resolve()
                    : Promise.reject(new Error('Năm sinh không hợp lệ')),
              },
            ]}
          >
            <InputNumber precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item label={PATIENT_FIELD_LABELS.career} name="career">
            <Select allowClear options={[...CAREER_OPTIONS]} />
          </Form.Item>
          <Form.Item name="ethnic" label={PATIENT_FIELD_LABELS.ethnic}>
            <Input maxLength={FIELD_LIMITS.ethnic} />
          </Form.Item>
        </div>
      </fieldset>
      {FIELD_GROUPS.map(({ title, fields }) => (
        <fieldset key={title} className="dm-field-group">
          <legend>{title}</legend>
          <div className="dm-fields">
            {fields.map(({ name, label, maxLength, validate, invalidMessage }) => (
              <Form.Item
                key={name}
                label={label}
                name={name}
                rules={
                  validate
                    ? [
                        {
                          validator: (_, value: string | null | undefined) =>
                            !value?.trim() || validate(value.trim())
                              ? Promise.resolve()
                              : Promise.reject(new Error(invalidMessage)),
                        },
                      ]
                    : undefined
                }
              >
                <Input
                  maxLength={maxLength}
                  inputMode={name === 'next_of_kin_phone' ? 'tel' : undefined}
                  placeholder={name === 'health_insurance_validate' ? 'YYYY-MM-DD' : undefined}
                />
              </Form.Item>
            ))}
          </div>
        </fieldset>
      ))}
    </>
  );
}
