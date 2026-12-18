import { UAS7_WEEK_DAYS, UAS7_WEEK_MAX, type Uas7WeekData } from '@drmayday/shared';
import { StyleSheet, Text, View } from 'react-native';
import { formatDisplayDate } from '@/lib/local-date';
import { colors, radius, shadows } from '@/theme';

export function WeekCard({ week }: { week: Uas7WeekData }) {
  return (
    <View style={styles.card}>
      <Text style={styles.title}>7 ngày gần nhất</Text>
      <Text style={styles.period}>
        {formatDisplayDate(week.start_date)} - {formatDisplayDate(week.end_date)}
      </Text>
      <Text style={styles.score}>
        {week.week_score}/{UAS7_WEEK_MAX}
      </Text>
      <Text style={styles.line}>Mức độ: {week.severity_label}</Text>
      <Text style={styles.line}>
        Đã chấm: {week.completed_days}/{UAS7_WEEK_DAYS} ngày
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 6,
    padding: 16,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    ...shadows.card,
  },
  title: { fontSize: 20, fontWeight: '700' },
  period: { fontSize: 18, color: colors.ink2 },
  score: { fontSize: 32, fontWeight: '700', color: colors.primary },
  line: { fontSize: 18 },
});
