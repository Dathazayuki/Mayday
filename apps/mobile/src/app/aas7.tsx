import {
  AAS7_DAILY_MAX,
  AAS7_DIARY_WEEK_MAX,
  AAS7_FIELD_LABELS,
  AAS7_ONSET_MAX_LENGTH,
  AAS7_SEVERITY_TONES,
  AAS7_WEEK_DAYS,
  ApiError,
  aas7DailyScore,
  describeError,
  type Aas7EligibilityData,
  type Aas7ScoreData,
  type Aas7ScoreField,
  type Aas7WeekData,
} from '@drmayday/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAuth } from '@/auth/auth-context';
import { AuthGate } from '@/components/auth-gate';
import { Banner } from '@/components/banner';
import { Card } from '@/components/card';
import { EmptyNote } from '@/components/empty-note';
import { OptionPicker } from '@/components/option-picker';
import { PrimaryButton } from '@/components/primary-button';
import { ScorePicker } from '@/components/uas7/score-picker';
import {
  fetchAas7Eligibility,
  fetchAas7History,
  fetchAas7Week,
  submitAas7Score,
} from '@/lib/aas7-api';
import { formatDisplayDate, todayLocalIso } from '@/lib/local-date';
import { colors, radius, tones } from '@/theme';

const SWELLING_OPTIONS = [
  { value: 'no', label: 'Không sưng phù' },
  { value: 'yes', label: 'Có đợt sưng phù' },
] as const;

const SCORE_FIELDS = Object.keys(AAS7_FIELD_LABELS) as Aas7ScoreField[];

interface Aas7State {
  eligibility: Aas7EligibilityData;
  scores: Aas7ScoreData[];
  week: Aas7WeekData | null;
}

async function loadState(patientId: number): Promise<Aas7State> {
  const eligibility = await fetchAas7Eligibility();
  if (eligibility.eligible !== 'true') return { eligibility, scores: [], week: null };
  const [scores, week] = await Promise.all([fetchAas7History(patientId), fetchAas7Week(patientId)]);
  return { eligibility, scores, week };
}

function TodayAas7Card({
  scoreDate,
  medicalRecordId,
  submitted,
  onChanged,
}: {
  scoreDate: string;
  medicalRecordId: string;
  submitted?: Aas7ScoreData;
  onChanged: () => Promise<void>;
}) {
  const [swelling, setSwelling] = useState<'no' | 'yes' | null>('no');
  const [onsetTime, setOnsetTime] = useState('');
  const [scores, setScores] = useState<Partial<Record<Aas7ScoreField, string | null>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSubmitted, setJustSubmitted] = useState<Aas7ScoreData | null>(null);

  const current = submitted ?? justSubmitted;
  const hasSwelling = swelling === 'yes';
  const previewScore = aas7DailyScore(hasSwelling, scores);

  async function handleSubmit() {
    if (swelling === null) {
      setError('Vui lòng chọn hôm nay có đợt sưng phù hay không.');
      return;
    }
    if (hasSwelling && SCORE_FIELDS.some((field) => !scores[field])) {
      setError('Vui lòng chọn đủ 4 mức điểm từ 0 đến 3.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const created = await submitAas7Score({
        medical_record_id: medicalRecordId,
        score_date: scoreDate,
        has_swelling: hasSwelling,
        onset_time: hasSwelling ? onsetTime.trim() || null : null,
        discomfort_score: hasSwelling ? Number(scores.discomfort_score) : null,
        activity_impact_score: hasSwelling ? Number(scores.activity_impact_score) : null,
        appearance_impact_score: hasSwelling ? Number(scores.appearance_impact_score) : null,
        overall_severity_score: hasSwelling ? Number(scores.overall_severity_score) : null,
      });
      setJustSubmitted(created);
      await onChanged();
    } catch (e) {
      if (e instanceof ApiError && e.code === '5002') {
        await onChanged();
      } else {
        setError(describeError(e));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <Text style={styles.cardTitle}>Hôm nay · {formatDisplayDate(scoreDate)}</Text>
      {current ? (
        <View style={styles.submittedBox}>
          <Banner tone="success" message="Bạn đã chấm điểm AAS7 hôm nay." />
          <Text style={styles.fact}>
            Phù mạch: <Text style={styles.bold}>{current.has_swelling ? 'Có' : 'Không'}</Text>
          </Text>
          <Text style={styles.fact}>
            Tổng điểm ngày:{' '}
            <Text style={styles.bold}>
              {current.daily_score}/{AAS7_DAILY_MAX}
            </Text>
          </Text>
          {current.has_swelling && current.onset_time ? (
            <Text style={styles.fact}>Thời điểm: {current.onset_time}</Text>
          ) : null}
        </View>
      ) : (
        <View style={styles.form}>
          {error && <Banner tone="error" message={error} />}
          <OptionPicker
            label="Có đợt sưng phù (phù mạch) không?"
            options={SWELLING_OPTIONS}
            value={swelling}
            onChange={(value) => {
              setSwelling(value);
              setError(null);
            }}
          />
          {hasSwelling && (
            <>
              <View style={styles.inputGroup}>
                <Text style={styles.label}>Thời điểm xuất hiện / kéo dài</Text>
                <TextInput
                  style={styles.input}
                  value={onsetTime}
                  onChangeText={setOnsetTime}
                  maxLength={AAS7_ONSET_MAX_LENGTH}
                  placeholder="VD: Sáng, kéo dài 1–8 giờ"
                  placeholderTextColor={colors.ink3}
                />
              </View>
              {SCORE_FIELDS.map((field) => (
                <ScorePicker
                  key={field}
                  label={AAS7_FIELD_LABELS[field]}
                  value={scores[field] ?? null}
                  onChange={(value) => {
                    setScores((prev) => ({ ...prev, [field]: value }));
                    setError(null);
                  }}
                />
              ))}
            </>
          )}
          <Text style={styles.preview}>
            Điểm dự kiến hôm nay:{' '}
            <Text style={styles.bold}>
              {previewScore}/{AAS7_DAILY_MAX}
            </Text>
          </Text>
          <PrimaryButton
            title={submitting ? 'Đang gửi…' : 'Gửi điểm AAS7'}
            disabled={submitting}
            onPress={() => void handleSubmit()}
          />
        </View>
      )}
    </Card>
  );
}

function Aas7WeekCard({ week }: { week: Aas7WeekData }) {
  const score = Number(week.week_score);
  const tone = tones[AAS7_SEVERITY_TONES[week.severity_label] ?? 'primary'];
  return (
    <Card>
      <Text style={styles.cardTitle}>AAS7 tuần này</Text>
      <View style={styles.scoreRow}>
        <Text style={styles.score}>
          {week.week_score}
          <Text style={styles.scoreMax}>/{AAS7_DIARY_WEEK_MAX}</Text>
        </Text>
        <Text style={[styles.pill, { color: tone.fg, backgroundColor: tone.bg }]}>
          {week.severity_label}
        </Text>
      </View>
      <View style={styles.track}>
        <View
          style={[
            styles.bar,
            {
              width: `${Math.min(100, (score / AAS7_DIARY_WEEK_MAX) * 100)}%`,
              backgroundColor: tone.fg,
            },
          ]}
        />
      </View>
      <Text style={styles.muted}>
        Đã chấm {week.completed_days}/{AAS7_WEEK_DAYS} ngày · Có phù mạch {week.swelling_days} ngày
      </Text>
      <Text style={styles.muted}>
        Kỳ tính: {formatDisplayDate(week.start_date)} – {formatDisplayDate(week.end_date)}
      </Text>
    </Card>
  );
}

function Aas7HistoryCard({ scores }: { scores: Aas7ScoreData[] }) {
  return (
    <Card>
      <Text style={styles.cardTitle}>Lịch sử AAS7</Text>
      {scores.length === 0 ? (
        <Text style={styles.muted}>Bạn chưa ghi nhật ký AAS7.</Text>
      ) : (
        <View style={styles.historyList}>
          {scores.map((item) => {
            const tone = item.has_swelling ? tones.amber : tones.green;
            return (
              <View key={item.score_date} style={styles.historyRow}>
                <View style={styles.historyMain}>
                  <Text style={styles.historyDate}>{formatDisplayDate(item.score_date)}</Text>
                  <Text style={styles.muted}>
                    {item.has_swelling
                      ? item.onset_time
                        ? `Có phù mạch · ${item.onset_time}`
                        : 'Có phù mạch'
                      : 'Không có phù mạch'}
                  </Text>
                </View>
                <Text style={[styles.historyScore, { color: tone.fg, backgroundColor: tone.bg }]}>
                  {item.daily_score}/{AAS7_DAILY_MAX}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </Card>
  );
}

function Aas7Content() {
  const { user } = useAuth();
  const userId = user?.user_id;
  const [state, setState] = useState<Aas7State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [today, setToday] = useState(todayLocalIso);
  const latestRequest = useRef(0);

  const load = useCallback(async () => {
    const patientId = Number(userId);
    if (!Number.isInteger(patientId)) {
      setError('Không xác định được tài khoản. Vui lòng đăng nhập lại.');
      return;
    }
    const requestId = ++latestRequest.current;
    setError(null);
    try {
      const next = await loadState(patientId);
      if (requestId === latestRequest.current) setState(next);
    } catch (e) {
      if (requestId === latestRequest.current) setError(describeError(e));
    }
  }, [userId]);

  const reload = useCallback(() => {
    setToday(todayLocalIso());
    return load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') void reload();
    });
    return () => subscription.remove();
  }, [reload]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await reload();
    } finally {
      setRefreshing(false);
    }
  }

  const medicalRecordId =
    state?.eligibility.eligible === 'true' && state.eligibility.medical_record_id
      ? state.eligibility.medical_record_id
      : undefined;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} />
      }
    >
      {error && <Banner tone="error" message={error} />}
      {error && <PrimaryButton title="Thử lại" variant="secondary" onPress={() => void load()} />}
      {!state ? (
        !error && <ActivityIndicator size="large" color={colors.primary} />
      ) : !medicalRecordId ? (
        <EmptyNote
          message="Bạn cần có bệnh án đang điều trị để chấm điểm AAS7"
          icon={{ ios: 'chart.bar', android: 'monitoring', web: 'monitoring' }}
        />
      ) : (
        <>
          <TodayAas7Card
            key={today}
            scoreDate={today}
            medicalRecordId={medicalRecordId}
            submitted={state.scores.find((score) => score.score_date === today)}
            onChanged={load}
          />
          {state.week && <Aas7WeekCard week={state.week} />}
          <Aas7HistoryCard scores={state.scores} />
        </>
      )}
    </ScrollView>
  );
}

export default function Aas7Screen() {
  return (
    <AuthGate require="signed-in">
      <Aas7Content />
    </AuthGate>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, gap: 16, paddingBottom: 32 },
  cardTitle: { fontSize: 19, fontWeight: '700', color: colors.ink },
  submittedBox: { gap: 8 },
  form: { gap: 14 },
  inputGroup: { gap: 6 },
  label: { fontSize: 18, fontWeight: '600', color: colors.ink },
  input: {
    minHeight: 52,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    fontSize: 17,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  preview: { fontSize: 16, color: colors.ink2 },
  fact: { fontSize: 16, color: colors.ink },
  bold: { fontWeight: '700', color: colors.ink },
  scoreRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  score: { fontSize: 38, fontWeight: '800', color: colors.ink },
  scoreMax: { fontSize: 19, fontWeight: '600', color: colors.ink3 },
  pill: {
    overflow: 'hidden',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radius.pill,
    fontSize: 15,
    fontWeight: '700',
  },
  track: {
    height: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.line2,
    overflow: 'hidden',
  },
  bar: { height: '100%', borderRadius: radius.pill },
  muted: { fontSize: 15, lineHeight: 21, color: colors.ink2 },
  historyList: { gap: 10 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.line2,
  },
  historyMain: { flex: 1, gap: 2 },
  historyDate: { fontSize: 16, fontWeight: '700', color: colors.ink },
  historyScore: {
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    fontSize: 15,
    fontWeight: '700',
  },
});
