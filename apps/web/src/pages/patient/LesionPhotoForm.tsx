import {
  ALLOWED_IMAGE_MIME_TYPES,
  LESION_MILESTONES,
  LESION_MILESTONE_LABELS,
  LESION_PATHS,
  MEDIA_MAX_FILE_BYTES,
  SYMPTOM_SCORE_FIELDS,
  SYMPTOM_SCORE_LABELS,
  SYMPTOM_SCORE_MAX,
  buildPhotoCreate,
  buildPhotoPatch,
  newPhotoValues,
  toPhotoValues,
  validatePhotoForm,
  type LesionPhotoListItem,
  type PhotoFormValues,
} from '@drmayday/shared';
import { Form, Input, Modal, Select, Space } from 'antd';
import { useEffect, useId, useRef, useState } from 'react';
import { apiClient } from '../../api';
import { useLesionMutation } from '../../clinical/lesions-api';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { AuthorizedImage } from '../../components/media/AuthorizedImage';
import { uploadRecordImage } from '../../components/media/media-api';
import { LesionDateTimeField } from './LesionContextFields';

const SCORE_OPTIONS = Array.from({ length: SYMPTOM_SCORE_MAX + 1 }, (_, score) => ({
  value: String(score),
  label: `${score}/${SYMPTOM_SCORE_MAX}`,
}));
const ACCEPTED_FILES = ALLOWED_IMAGE_MIME_TYPES.join(',');

function checkImage(file: File | undefined): string | undefined {
  if (!file) return 'Vui lòng chụp hoặc chọn một ảnh';
  if (!(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) {
    return 'Chỉ chấp nhận ảnh JPG, PNG hoặc WebP';
  }
  if (file.size > MEDIA_MAX_FILE_BYTES) return 'Ảnh tối đa 5 MB';
}

function PhotoPreview({ image }: { image: File }) {
  const preview = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const element = preview.current;
    if (!element) return;
    const objectUrl = URL.createObjectURL(image);
    element.src = objectUrl;
    return () => URL.revokeObjectURL(objectUrl);
  }, [image]);
  return (
    <img
      ref={preview}
      alt="Xem trước ảnh đã chọn"
      width={120}
      height={120}
      style={{ objectFit: 'cover' }}
    />
  );
}

export function LesionPhotoForm({
  episodeId,
  locationId,
  recordId,
  clinical,
  photo,
  onClose,
}: {
  episodeId: string;
  locationId: string;
  recordId: string;
  clinical: boolean;
  photo?: LesionPhotoListItem;
  onClose: () => void;
}) {
  const [form] = Form.useForm<PhotoFormValues>();
  const formId = useId();
  const [initial] = useState(() => (photo ? toPhotoValues(photo) : newPhotoValues()));
  const [image, setImage] = useState<File>();
  const [imageError, setImageError] = useState<string>();
  const uploaded = useRef<{ file: File; id: string } | null>(null);
  const save = useLesionMutation(async (values: { fields: PhotoFormValues; file?: File }) => {
    if (photo)
      return apiClient.patch(
        LESION_PATHS.photoMilestone(photo.photo_id),
        buildPhotoPatch(values.fields),
      );
    if (!values.file) return;

    if (uploaded.current?.file !== values.file) {
      const attachment = await uploadRecordImage(values.file, recordId, clinical);
      uploaded.current = { file: values.file, id: attachment.id };
    }
    const request = buildPhotoCreate(values.fields, {
      episodeId,
      locationId,
      attachmentId: uploaded.current.id,
    });
    if (request) await apiClient.post(LESION_PATHS.photos, request);
  });

  async function submit(values: PhotoFormValues) {
    const errors = validatePhotoForm(photo ? { ...values, taken_at: '' } : values);
    const fileError = photo ? undefined : checkImage(image);
    setImageError(fileError);
    form.setFields(
      (['milestone', 'hives_count', 'local_auas', 'taken_at'] as const).map((name) => ({
        name,
        errors: errors[name] ? [errors[name]] : [],
      })),
    );
    if (fileError || Object.keys(errors).length) return;
    try {
      await save.mutateAsync({ fields: values, file: image });
      onClose();
    } catch {
      // Giữ mã ảnh đã tải lên để lần thử lại chỉ gửi thông tin tổn thương.
    }
  }

  function pickImage(file?: File) {
    if (!file) return;
    save.reset();
    setImage(file);
    setImageError(checkImage(file));
  }

  return (
    <Modal
      open
      title={photo ? 'Sửa ảnh tổn thương' : 'Thêm ảnh tổn thương'}
      onCancel={onClose}
      closable={!save.isPending}
      keyboard={!save.isPending}
      mask={{ closable: !save.isPending }}
      cancelButtonProps={{ disabled: save.isPending }}
      okButtonProps={{ htmlType: 'submit', form: formId }}
      okText="Lưu ảnh"
      cancelText="Huỷ"
      confirmLoading={save.isPending}
    >
      <QueryErrorAlert error={save.error} />
      {photo ? (
        <AuthorizedImage fileUrl={photo.attachment.file_url} alt="Ảnh tổn thương đang sửa" />
      ) : (
        <Form.Item
          validateStatus={imageError ? 'error' : undefined}
          help={imageError || 'JPG, PNG hoặc WebP, tối đa 5 MB'}
        >
          <Space orientation="vertical" size="small">
            <label htmlFor={`${formId}-file`}>Chọn ảnh</label>
            <Input
              id={`${formId}-file`}
              type="file"
              accept={ACCEPTED_FILES}
              disabled={save.isPending}
              onChange={(event) => pickImage(event.target.files?.[0])}
            />
            <label htmlFor={`${formId}-camera`}>Chụp ảnh trên thiết bị hỗ trợ</label>
            <Input
              id={`${formId}-camera`}
              type="file"
              accept="image/*"
              capture="environment"
              disabled={save.isPending}
              onChange={(event) => pickImage(event.target.files?.[0])}
            />
            {image && <span>Ảnh đã chọn: {image.name}</span>}
            {image && !imageError && <PhotoPreview image={image} />}
          </Space>
        </Form.Item>
      )}
      <Form
        form={form}
        id={formId}
        name={formId}
        layout="vertical"
        initialValues={initial}
        disabled={save.isPending}
        onFinish={submit}
      >
        <Form.Item name="milestone" label="Mốc tiến triển" required>
          <Select
            options={LESION_MILESTONES.map((value) => ({
              value,
              label: LESION_MILESTONE_LABELS[value],
            }))}
            virtual={false}
          />
        </Form.Item>
        {SYMPTOM_SCORE_FIELDS.map((field) => (
          <Form.Item
            key={field}
            name={field}
            label={SYMPTOM_SCORE_LABELS[field]}
            getValueProps={(value: string | undefined) => ({ value: value || undefined })}
            normalize={(value) => value ?? ''}
          >
            <Select options={SCORE_OPTIONS} virtual={false} allowClear placeholder="Chưa chấm" />
          </Form.Item>
        ))}
        <Form.Item name="hives_count" label="Số nốt sẩn">
          <Input inputMode="numeric" />
        </Form.Item>
        <Form.Item name="local_auas" label="AUAS cục bộ">
          <Input inputMode="numeric" />
        </Form.Item>
        {!photo && <LesionDateTimeField name="taken_at" label="Thời điểm chụp" />}
      </Form>
    </Modal>
  );
}
