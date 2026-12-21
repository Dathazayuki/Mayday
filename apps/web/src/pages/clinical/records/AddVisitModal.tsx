import {
  describeError,
  vietnamDate,
  type CreateVisitRequest,
  type VisitData,
} from '@drmayday/shared';
import { Alert, App, Form, Modal } from 'antd';
import { useRef, useState } from 'react';
import { useAddVisit, useUpdateVisit } from '../../../clinical/visits-api';
import { formatDate } from '../../../lib/format-date';
import { RoomField } from './RoomField';
import { VisitAas7Field } from './VisitAas7Field';

interface AddVisitValues {
  room_id?: number;
  chronic?: { aas7_score?: number | null };
}

type CreatedVisit = Pick<VisitData, 'visit_id' | 'visit_number'>;

/**
 * Hộp "Thêm phiên khám" (spec B, mục 8.7): POST /medical_records/:id/visits với ngày khám hôm nay (API
 * lấy hôm nay giờ Việt Nam khi vắng `visit_date`, D-B23); phòng khám chọn được, để trống = chưa phân
 * phòng (MT-115).
 */
export function AddVisitModal({
  recordId,
  canScoreAas7 = false,
  open,
  onClose,
}: {
  recordId: number;
  canScoreAas7?: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const [form] = Form.useForm<AddVisitValues>();
  const add = useAddVisit();
  const update = useUpdateVisit();
  const { message } = App.useApp();
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const [unscored, setUnscored] = useState<(CreatedVisit & { error: string }) | null>(null);

  // POST chỉ nhận phòng và ngày khám. Điểm nhập kèm phải PATCH đúng phiên vừa tạo.
  async function submit(values: AddVisitValues) {
    if (busy.current || (unscored && !canScoreAas7)) return;
    busy.current = true;
    setSaving(true);
    const body: CreateVisitRequest =
      values.room_id === undefined ? {} : { room_id: values.room_id };
    const score = canScoreAas7 ? values.chronic?.aas7_score : null;
    let visit: CreatedVisit | null = unscored;
    try {
      visit = visit ?? (await add.mutateAsync({ recordId, body }));
      if (score != null) {
        await update.mutateAsync({ id: visit.visit_id, body: { chronic: { aas7_score: score } } });
      }
      void message.success(
        unscored
          ? 'Đã lưu điểm AAS7'
          : score == null
            ? 'Đã thêm phiên khám'
            : 'Đã thêm phiên khám và lưu điểm AAS7',
      );
      onClose();
    } catch (error) {
      if (visit) {
        setUnscored({
          visit_id: visit.visit_id,
          visit_number: visit.visit_number,
          error: describeError(error),
        });
      } else {
        void message.error(describeError(error));
      }
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <Modal
      title={unscored ? 'Bổ sung điểm AAS7' : 'Thêm phiên khám'}
      open={open}
      onCancel={() => {
        if (!busy.current) onClose();
      }}
      afterClose={() => setUnscored(null)}
      onOk={() => form.submit()}
      okText={unscored ? 'Lưu điểm AAS7' : 'Thêm phiên khám'}
      cancelText={unscored ? 'Đóng' : 'Huỷ'}
      okButtonProps={{ disabled: !!unscored && !canScoreAas7 }}
      cancelButtonProps={{ disabled: saving }}
      confirmLoading={saving}
      closable={!saving}
      keyboard={!saving}
      mask={{ closable: !saving }}
      destroyOnHidden
    >
      <Form<AddVisitValues>
        form={form}
        name="add-visit"
        layout="vertical"
        disabled={saving}
        preserve={false}
        onFinish={(values) => void submit(values)}
      >
        {unscored ? (
          <Alert
            type="warning"
            showIcon
            title={`Đã tạo phiên khám lần ${unscored.visit_number}, chưa lưu được điểm AAS7.`}
            description={unscored.error}
          />
        ) : (
          <p>
            Phiên khám mới của bệnh án <span className="num">#{recordId}</span>, ngày khám hôm nay{' '}
            {formatDate(vietnamDate())}.
          </p>
        )}
        {canScoreAas7 && <VisitAas7Field required={!!unscored} />}
        {!unscored && <RoomField />}
      </Form>
    </Modal>
  );
}
