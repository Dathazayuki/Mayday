import { UAS7_FIELD_LABELS, UAS7_DAILY_MAX, type Uas7ScoreData } from '@drmayday/shared';
import { StyleSheet, Text, View } from 'react-native';
import { formatDisplayDate } from '@/lib/local-date';
import { EmptyNote } from '@/components/empty-note';
import { colors, radius, shadows } from '@/theme';

export function HistoryList({ scores }: { scores: Uas7ScoreData[] }) {
  return (
    <View style={styles.list}>
      <Text style={styles.title}>Lịch sử chấm điểm</Text>
      {scores.length === 0 ? (
        <EmptyNote
          message="Bạn chưa chấm điểm ngày nào."
          icon={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }}
        />
      ) : (
        scores.map((score) => (
          <View key={score.score_date} style={styles.item}>
            <View style={styles.header}>
              <Text style={styles.date}>{formatDisplayDate(score.score_date)}</Text>
              <Text style={styles.total}>
                {score.daily_score}/{UAS7_DAILY_MAX}
              </Text>
            </View>
            <Text style={styles.detail}>
              {UAS7_FIELD_LABELS.iss7}: {score.iss7} · {UAS7_FIELD_LABELS.hss7}: {score.hss7}
            </Text>
            {score.note ? <Text style={styles.detail}>Ghi chú: {score.note}</Text> : null}
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  title: { fontSize: 20, fontWeight: '700' },
  item: {
    gap: 4,
    padding: 16,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    ...shadows.card,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between' },
  date: { fontSize: 18, fontWeight: '700' },
  total: { fontSize: 18, fontWeight: '700', color: colors.primary },
  detail: { fontSize: 18, color: colors.ink },
});
