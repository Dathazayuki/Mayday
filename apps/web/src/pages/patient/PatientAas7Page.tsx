import {
  AAS7_DAILY_MAX,
  AAS7_FIELD_LABELS,
  AAS7_LEVEL_LABELS,
  AAS7_ONSET_MAX_LENGTH,
  ApiError,
  aas7DailyScore,
  isValidAas7Score,
  vietnamDate,
  type Aas7ScoreData,
  type Aas7ScoreField,
} from '@drmayday/shared';
import { Alert, Button, Descriptions, Form, Input, Radio, Select, Skeleton, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { useAas7Eligibility, usePatientAas7History, useSubmitAas7 } from '../../clinical/aas7-api';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';
import { formatDate } from '../../lib/format-date';
import { Aas7DiaryPanel } from '../clinical/Aas7DiaryPanel';
import { usePatientUserId } from './patient-session';

const SCORES = Object.entries(AAS7_LEVEL_LABELS).map(([value, label]) => ({
  value: Number(value),
  label: `${value} điểm · ${label}`,
}));

const SCORE_FIELDS = Object.keys(AAS7_FIELD_LABELS) as Aas7ScoreField[];

interface Aas7FormValues {
  has_swelling: boolean;
  onset_time?: string;
  discomfort_score?: number;
  activity_impact_score?: number;
  appearance_impact_score?: number;
  overall_severity_score?: number;
}

function TodayAas7({
  date,
  recordId,
  submitted,
}: {
  date: string;
  recordId: string;
  submitted?: Aas7ScoreData;
}) {
  const [form] = Form.useForm<Aas7FormValues>();
  const submit = useSubmitAas7();
  const [sent, setSent] = useState<Aas7ScoreData>();
  const hasSwelling = Form.useWatch('has_swelling', form) ?? false;
  const discomfort = Form.useWatch('discomfort_score', form);
  const activity = Form.useWatch('activity_impact_score', form);
  const appearance = Form.useWatch('appearance_impact_score', form);
  const severity = Form.useWatch('overall_severity_score', form);

  const score = submitted ?? sent;
  const duplicate = submit.error instanceof ApiError && submit.error.code === '5002';
  const previewScore = aas7DailyScore(hasSwelling, {
    discomfort_score: discomfort,
    activity_impact_score: activity,
    appearance_impact_score: appearance,
    overall_severity_score: severity,
  });

  async function save(values: Aas7FormValues) {
    try {
      const created = await submit.mutateAsync({
        medical_record_id: recordId,
        score_date: date,
        has_swelling: values.has_swelling,
        onset_time: values.has_swelling ? values.onset_time?.trim() || null : null,
        discomfort_score: values.has_swelling ? values.discomfort_score : null,
        activity_impact_score: values.has_swelling ? values.activity_impact_score : null,
        appearance_impact_score: values.has_swelling ? values.appearance_impact_score : null,
        overall_severity_score: values.has_swelling ? values.overall_severity_score : null,
      });
      setSent(created);
    } catch {
      // Mutation tự tải lại lịch sử để đồng bộ nếu đã chấm từ thiết bị khác.
    }
  }

  return (
    <Panel title={`Hôm nay · ${formatDate(date)}`}>
      {score || duplicate ? (
        <>
          <Alert showIcon type="success" title="Bạn đã chấm điểm AAS7 hôm nay" />
          {score && (
            <Descriptions size="small" column={{ xs: 1, sm: 2 }} style={{ marginTop: 16 }}>
              <Descriptions.Item label="Đợt sưng phù">
                {score.has_swelling ? 'Có' : 'Không'}
              </Descriptions.Item>
              <Descriptions.Item label="Tổng ngày">
                {score.daily_score}/{AAS7_DAILY_MAX}
              </Descriptions.Item>
              {score.has_swelling && score.onset_time && (
                <Descriptions.Item label="Thời điểm xuất hiện">
                  {score.onset_time}
                </Descriptions.Item>
              )}
              {score.has_swelling &&
                SCORE_FIELDS.map((field) => (
                  <Descriptions.Item key={field} label={AAS7_FIELD_LABELS[field]}>
                    {score[field] ?? '—'}
                  </Descriptions.Item>
                ))}
            </Descriptions>
          )}
        </>
      ) : (
        <Form<Aas7FormValues>
          form={form}
          name="patient-aas7"
          layout="vertical"
          initialValues={{ has_swelling: false }}
          onFinish={save}
          disabled={submit.isPending}
        >
          <QueryErrorAlert error={submit.error} />
          <Form.Item
            name="has_swelling"
            label="Hôm nay bạn có xuất hiện đợt sưng phù (phù mạch) không?"
            rules={[{ required: true, message: 'Vui lòng chọn trạng thái sưng phù' }]}
          >
            <Radio.Group
              options={[
                { value: false, label: 'Không có đợt sưng phù' },
                { value: true, label: 'Có đợt sưng phù (phù mạch)' },
              ]}
            />
          </Form.Item>

          {hasSwelling && (
            <>
              <Form.Item name="onset_time" label="Thời điểm xuất hiện / kéo dài">
                <Input maxLength={AAS7_ONSET_MAX_LENGTH} placeholder="VD: Sáng, kéo dài 1–8 giờ" />
              </Form.Item>
              {SCORE_FIELDS.map((field) => (
                <Form.Item
                  key={field}
                  name={field}
                  label={AAS7_FIELD_LABELS[field]}
                  rules={[
                    {
                      required: true,
                      validator: (_, value: unknown) =>
                        isValidAas7Score(value)
                          ? Promise.resolve()
                          : Promise.reject(new Error('Vui lòng chọn điểm từ 0 đến 3')),
                    },
                  ]}
                >
                  <Select options={SCORES} virtual={false} />
                </Form.Item>
              ))}
            </>
          )}

          <Typography.Paragraph type="secondary">
            Điểm dự kiến hôm nay:{' '}
            <Typography.Text strong className="num">
              {previewScore}/{AAS7_DAILY_MAX}
            </Typography.Text>
          </Typography.Paragraph>
          <Button type="primary" htmlType="submit" loading={submit.isPending}>
            Gửi điểm AAS7
          </Button>
        </Form>
      )}
    </Panel>
  );
}

function EligibleAas7({ recordId }: { recordId: string }) {
  const id = usePatientUserId();
  const history = usePatientAas7History(id);
  const [today, setToday] = useState(() => vietnamDate());

  useEffect(() => {
    const checkDate = () => setToday(vietnamDate());
    const timer = window.setInterval(checkDate, 30_000);
    window.addEventListener('focus', checkDate);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', checkDate);
    };
  }, []);

  return (
    <>
      {history.isPending && (
        <Panel>
          <Skeleton active />
        </Panel>
      )}
      {history.data && (
        <TodayAas7
          key={`${today}-${recordId}`}
          date={today}
          recordId={recordId}
          submitted={history.data.find((score) => score.score_date === today)}
        />
      )}
      <Aas7DiaryPanel patientId={id} patientView />
    </>
  );
}

export function PatientAas7Page() {
  const eligibility = useAas7Eligibility();
  const recordId =
    eligibility.data?.eligible === 'true' && eligibility.data.medical_record_id
      ? eligibility.data.medical_record_id
      : undefined;

  return (
    <Page
      title="Chấm điểm AAS7 (Phù mạch)"
      subtitle="Nhật ký theo dõi phù mạch hằng ngày (0–12 điểm/ngày, 0–84 điểm/tuần)"
    >
      {eligibility.isPending && (
        <Panel>
          <Skeleton active />
        </Panel>
      )}
      {eligibility.isError && (
        <Panel>
          <QueryErrorAlert error={eligibility.error} />
          <Button onClick={() => void eligibility.refetch()}>Thử lại</Button>
        </Panel>
      )}
      {recordId ? (
        <EligibleAas7 recordId={recordId} />
      ) : (
        eligibility.data && (
          <Alert showIcon type="info" title="Bạn cần có bệnh án đang điều trị để chấm điểm AAS7" />
        )
      )}
    </Page>
  );
}
