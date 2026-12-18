import {
  ApiError,
  UAS7_FIELD_LABELS,
  UAS7_LEVEL_LABELS,
  dailyScore,
  isValidUas7Score,
  vietnamDate,
  type Uas7ScoreData,
} from '@drmayday/shared';
import { Alert, Button, Descriptions, Form, Input, Select, Skeleton } from 'antd';
import { useEffect, useState } from 'react';
import { usePatientUas7History, useSubmitUas7, useUas7Eligibility } from '../../clinical/uas7-api';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';
import { formatDate } from '../../lib/format-date';
import { Uas7Panel } from '../clinical/Uas7Panel';
import { usePatientUserId } from './patient-session';

const SCORES = Object.entries(UAS7_LEVEL_LABELS).map(([value, label]) => ({
  value,
  label: `${value} điểm · ${label}`,
}));

type ScoreValues = { iss7: string; hss7: string; note?: string };

function TodayScore({
  date,
  recordId,
  submitted,
}: {
  date: string;
  recordId: string;
  submitted?: Uas7ScoreData;
}) {
  const submit = useSubmitUas7();
  const [sent, setSent] = useState<Uas7ScoreData>();
  const score = submitted ?? sent;
  const duplicate = submit.error instanceof ApiError && submit.error.code === '5002';

  async function save({ iss7, hss7, note }: ScoreValues) {
    try {
      const created = await submit.mutateAsync({
        medical_record_id: recordId,
        record_source: 'clinical',
        score_date: date,
        iss7,
        hss7,
        note: note?.trim() || undefined,
      });
      setSent(created);
    } catch {
      // Mutation tải lại lịch sử kể cả khi điểm đã được gửi từ thiết bị khác.
    }
  }

  return (
    <Panel title={`Hôm nay · ${formatDate(date)}`}>
      {score || duplicate ? (
        <>
          <Alert showIcon type="success" title="Bạn đã chấm điểm hôm nay" />
          {score && (
            <Descriptions size="small" column={{ xs: 1, sm: 2 }} style={{ marginTop: 16 }}>
              <Descriptions.Item label={UAS7_FIELD_LABELS.iss7}>{score.iss7}</Descriptions.Item>
              <Descriptions.Item label={UAS7_FIELD_LABELS.hss7}>{score.hss7}</Descriptions.Item>
              <Descriptions.Item label="Tổng ngày">
                {dailyScore(score.iss7, score.hss7)}
              </Descriptions.Item>
              {score.note && <Descriptions.Item label="Ghi chú">{score.note}</Descriptions.Item>}
            </Descriptions>
          )}
        </>
      ) : (
        <Form<ScoreValues>
          name="patient-uas7"
          layout="vertical"
          onFinish={save}
          disabled={submit.isPending}
        >
          <QueryErrorAlert error={submit.error} />
          {(Object.keys(UAS7_FIELD_LABELS) as (keyof typeof UAS7_FIELD_LABELS)[]).map((field) => (
            <Form.Item
              key={field}
              name={field}
              label={UAS7_FIELD_LABELS[field]}
              rules={[
                {
                  required: true,
                  validator: (_, value: unknown) =>
                    isValidUas7Score(value)
                      ? Promise.resolve()
                      : Promise.reject(new Error('Vui lòng chọn điểm từ 0 đến 3')),
                },
              ]}
            >
              <Select options={SCORES} virtual={false} />
            </Form.Item>
          ))}
          <Form.Item name="note" label="Ghi chú">
            <Input.TextArea maxLength={500} />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={submit.isPending}>
            Gửi điểm
          </Button>
        </Form>
      )}
    </Panel>
  );
}

function EligibleUas7({ recordId }: { recordId: string }) {
  const id = usePatientUserId();
  const history = usePatientUas7History(id);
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
        <TodayScore
          key={`${today}-${recordId}`}
          date={today}
          recordId={recordId}
          submitted={history.data.find((score) => score.score_date === today)}
        />
      )}
      <Uas7Panel patientId={id} patientView />
    </>
  );
}

export function PatientUas7Page() {
  const eligibility = useUas7Eligibility();
  const recordId =
    eligibility.data?.eligible === 'true' ? eligibility.data.medical_record_id : undefined;
  return (
    <Page title="Chấm điểm UAS7">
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
        <EligibleUas7 recordId={recordId} />
      ) : (
        eligibility.data && (
          <Alert showIcon type="info" title="Bạn cần có bệnh án đang điều trị để chấm điểm UAS7" />
        )
      )}
    </Page>
  );
}
