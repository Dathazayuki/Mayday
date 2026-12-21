import {
  ApiError,
  UAS7_DAILY_MAX,
  UAS7_FIELD_LABELS,
  UAS7_LEVEL_LABELS,
  dailyScore,
  isValidUas7Score,
  vietnamDate,
  type Uas7ScoreData,
} from '@drmayday/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Descriptions, Input, Skeleton } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import {
  UAS7_KEY,
  usePatientUas7History,
  useSubmitUas7,
  useUas7Eligibility,
} from '../../clinical/uas7-api';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { Page } from '../../layout/Page';
import { Panel } from '../../layout/Panel';
import { formatDate } from '../../lib/format-date';
import { Uas7Panel } from '../clinical/Uas7Panel';
import { usePatientUserId } from './patient-session';

const scoreKeys = ['iss7', 'hss7'] as const;

function TodayScore({
  date,
  recordId,
  submitted,
  onNewDay,
}: {
  date: string;
  recordId: string;
  submitted?: Uas7ScoreData;
  onNewDay: () => void;
}) {
  const submit = useSubmitUas7();
  const [scores, setScores] = useState({ iss7: '', hss7: '' });
  const [note, setNote] = useState('');
  const complete = isValidUas7Score(scores.iss7) && isValidUas7Score(scores.hss7);
  const score = submitted ?? submit.data;
  const duplicate = submit.error instanceof ApiError && submit.error.code === '5002';

  function save() {
    if (!complete || submit.isPending) return;
    if (date !== vietnamDate()) {
      onNewDay();
      return;
    }
    submit.mutate({
      medical_record_id: recordId,
      record_source: 'clinical',
      score_date: date,
      ...scores,
      note: note.trim() || undefined,
    });
  }

  return (
    <Panel className="dm-uas-entry" title={`Hôm nay · ${formatDate(date)}`}>
      {score || duplicate ? (
        <>
          <Alert showIcon type="success" title="Bạn đã chấm điểm hôm nay" />
          {score && (
            <Descriptions size="small" column={{ xs: 1, sm: 2 }} style={{ marginTop: 16 }}>
              <Descriptions.Item label={UAS7_FIELD_LABELS.iss7}>{score.iss7}</Descriptions.Item>
              <Descriptions.Item label={UAS7_FIELD_LABELS.hss7}>{score.hss7}</Descriptions.Item>
              <Descriptions.Item label="Tổng ngày">
                <strong>
                  {dailyScore(score.iss7, score.hss7)}/{UAS7_DAILY_MAX}
                </strong>
              </Descriptions.Item>
              {score.note && <Descriptions.Item label="Ghi chú">{score.note}</Descriptions.Item>}
            </Descriptions>
          )}
        </>
      ) : (
        <form
          name="patient-uas7"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <QueryErrorAlert error={submit.error} />
          <p className="dm-uas-help">
            Chọn một mức cho mỗi triệu chứng. Bạn chỉ có thể gửi một lần trong ngày.
          </p>
          {scoreKeys.map((field) => (
            <fieldset key={field} className="dm-uas-field" disabled={submit.isPending}>
              <legend>{UAS7_FIELD_LABELS[field]}</legend>
              <div className="dm-uas-choices">
                {Object.entries(UAS7_LEVEL_LABELS).map(([value, label]) => (
                  <label key={value}>
                    <input
                      type="radio"
                      name={field}
                      value={value}
                      checked={scores[field] === value}
                      onChange={() => setScores({ ...scores, [field]: value })}
                    />
                    <span>
                      <strong>{value}</strong> {label}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <label htmlFor="patient-uas7-note">Ghi chú</label>
          <Input.TextArea
            id="patient-uas7-note"
            name="note"
            placeholder="Không bắt buộc"
            autoSize={{ minRows: 2, maxRows: 6 }}
            maxLength={500}
            value={note}
            disabled={submit.isPending}
            onChange={(event) => setNote(event.target.value)}
          />
          <footer className="dm-uas-submit">
            <span aria-live="polite">
              {complete ? (
                <strong>
                  Tổng hôm nay {dailyScore(scores.iss7, scores.hss7)}/{UAS7_DAILY_MAX}
                </strong>
              ) : scores.iss7 || scores.hss7 ? (
                `Còn thiếu ${UAS7_FIELD_LABELS[scores.iss7 ? 'hss7' : 'iss7'].toLowerCase()}`
              ) : (
                'Chưa chọn điểm'
              )}
            </span>
            <Button
              type="primary"
              htmlType="submit"
              loading={submit.isPending}
              disabled={!complete}
            >
              Gửi điểm
            </Button>
          </footer>
        </form>
      )}
    </Panel>
  );
}

function EligibleUas7({ recordId }: { recordId: string }) {
  const id = usePatientUserId();
  const history = usePatientUas7History(id);
  const [today, setToday] = useState(() => vietnamDate());
  const client = useQueryClient();
  const checkDate = useCallback(() => {
    const nextDate = vietnamDate();
    if (today !== nextDate) {
      setToday(nextDate);
      void client.invalidateQueries({ queryKey: UAS7_KEY });
    }
  }, [client, today]);

  useEffect(() => {
    const timer = window.setInterval(checkDate, 30_000);
    window.addEventListener('focus', checkDate);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', checkDate);
    };
  }, [checkDate]);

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
          onNewDay={checkDate}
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
          <Alert
            showIcon
            type="info"
            title="Bạn cần có bệnh án đang điều trị để chấm điểm UAS7"
            action={
              <Button onClick={() => void eligibility.refetch()} loading={eligibility.isFetching}>
                Kiểm tra lại
              </Button>
            }
          />
        )
      )}
    </Page>
  );
}
