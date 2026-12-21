import {
  initials,
  UAS7_SEVERITY_TONES,
  UAS7_WEEK_DAYS,
  UAS7_WEEK_MAX,
  vietnamDate,
  vietnamGreeting,
  vietnamWeekday,
  type Uas7WeekData,
} from '@drmayday/shared';
import { router, type Href } from 'expo-router';
import type { SymbolViewProps } from 'expo-symbols';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/auth/auth-context';
import { AppIcon } from '@/components/app-icon';
import { BrandHeader } from '@/components/brand-header';
import { Card } from '@/components/card';
import { PrimaryButton } from '@/components/primary-button';
import { formatDisplayDate } from '@/lib/local-date';
import { fetchWeekIfEligible } from '@/lib/uas7-api';
import { useLoader } from '@/lib/use-loader';
import { colors, radius, shadows, tones, type Tone } from '@/theme';

/** Lối tắt trên Trang chủ: tab hoặc màn con của app. */
const SHORTCUTS: readonly {
  title: string;
  caption: string;
  href: Href;
  icon: SymbolViewProps['name'];
  tone: Tone;
}[] = [
  {
    title: 'Chấm điểm AAS7',
    caption: 'Theo dõi phù mạch hằng ngày',
    href: '/aas7',
    icon: { ios: 'chart.bar.xaxis', android: 'analytics', web: 'analytics' },
    tone: 'primary',
  },
  {
    title: 'Tổn thương da',
    caption: 'Ghi nhận đợt nổi sẩn',
    href: '/lesions',
    icon: { ios: 'bandage.fill', android: 'healing', web: 'healing' },
    tone: 'primary',
  },
  {
    title: 'Bệnh án',
    caption: 'Xem và tự khai',
    href: '/records',
    icon: { ios: 'doc.text.fill', android: 'description', web: 'description' },
    tone: 'green',
  },
  {
    title: 'Thông báo',
    caption: 'Lịch hẹn, nhắc nhở',
    href: '/notifications',
    icon: { ios: 'bell.fill', android: 'notifications', web: 'notifications' },
    tone: 'amber',
  },
  {
    title: 'Kho ảnh',
    caption: 'Ảnh đã tải lên',
    href: '/media',
    icon: { ios: 'photo.on.rectangle', android: 'photo_library', web: 'photo_library' },
    tone: 'slate',
  },
];

/** Thẻ UAS7 tuần: điểm x/42, thanh tiến độ, mức độ, số ngày đã chấm; nút sang tab UAS7. */
function Uas7Card({
  week,
  loading,
  error,
}: {
  week: Uas7WeekData | null;
  loading: boolean;
  error: string | null;
}) {
  const score = week ? Number(week.week_score) : 0;
  const tone = tones[week ? (UAS7_SEVERITY_TONES[week.severity_label] ?? 'primary') : 'primary'];
  return (
    <Card raised style={styles.uas7}>
      <View style={styles.uas7Head}>
        <View style={[styles.iconBox, { backgroundColor: tones.primary.bg }]}>
          <AppIcon name={{ ios: 'chart.bar.fill', android: 'monitoring', web: 'monitoring' }} />
        </View>
        <Text style={styles.cardTitle}>UAS7 tuần này</Text>
      </View>
      {loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : error ? (
        <Text style={styles.muted}>{error}</Text>
      ) : week ? (
        <>
          <View style={styles.scoreRow}>
            <Text style={styles.score}>
              {week.week_score}
              <Text style={styles.scoreMax}>/{UAS7_WEEK_MAX}</Text>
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
                  width: `${Math.min(100, (score / UAS7_WEEK_MAX) * 100)}%`,
                  backgroundColor: tone.fg,
                },
              ]}
            />
          </View>
          <Text style={styles.muted}>
            Đã chấm {week.completed_days}/{UAS7_WEEK_DAYS} ngày ·{' '}
            {formatDisplayDate(week.start_date)} – {formatDisplayDate(week.end_date)}
          </Text>
        </>
      ) : (
        <Text style={styles.muted}>
          Bạn chấm điểm UAS7 khi có bệnh án mày đay mạn đang được bác sĩ theo dõi.
        </Text>
      )}
      <PrimaryButton title="Chấm điểm hôm nay" onPress={() => router.push('/uas7')} />
    </Card>
  );
}

/** Một dòng của khối tài khoản: icon + nhãn + mũi tên. */
function AccountRow({
  label,
  icon,
  danger = false,
  onPress,
}: {
  label: string;
  icon: SymbolViewProps['name'];
  danger?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <AppIcon name={icon} color={danger ? colors.red : colors.ink2} />
      <Text style={[styles.rowLabel, danger && styles.rowDanger]}>{label}</Text>
      <AppIcon
        name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
        size={18}
        color={colors.ink3}
      />
    </Pressable>
  );
}

export default function HomeScreen() {
  const { user, logout } = useAuth();
  const insets = useSafeAreaInsets();
  const [loggingOut, setLoggingOut] = useState(false);
  const patientId = Number(user?.user_id);
  const fetcher = useCallback(() => fetchWeekIfEligible(patientId), [patientId]);
  const summary = useLoader(fetcher);
  const today = vietnamDate();

  async function handleLogout() {
    setLoggingOut(true);
    await logout();
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={summary.refreshing}
          onRefresh={() => void summary.refresh()}
          tintColor={colors.onBrand}
        />
      }
    >
      <BrandHeader style={[styles.header, { paddingTop: insets.top + 20 }]}>
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={styles.date}>
              {vietnamWeekday(today)}, {formatDisplayDate(today)}
            </Text>
            <Text style={styles.greeting}>{vietnamGreeting()},</Text>
            <Text style={styles.name} numberOfLines={2}>
              {user?.full_name ?? ''}
            </Text>
          </View>
          <Pressable
            style={styles.avatar}
            onPress={() => router.push('/profile')}
            accessibilityRole="button"
            accessibilityLabel="Hồ sơ cá nhân"
          >
            <Text style={styles.avatarText}>{initials(user?.full_name)}</Text>
          </Pressable>
        </View>
        <Text style={styles.tagline}>
          Tự ghi nhận tổn thương da, chấm điểm UAS7 hằng ngày và theo dõi bệnh án của bạn.
        </Text>
      </BrandHeader>

      <View style={styles.body}>
        <Uas7Card
          week={summary.data?.week ?? null}
          loading={summary.data === null && summary.error === null}
          error={summary.error}
        />

        <Text style={styles.section}>Truy cập nhanh</Text>
        <View style={styles.grid}>
          {SHORTCUTS.map((item) => (
            <Pressable
              key={item.title}
              style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
              onPress={() => router.push(item.href)}
              accessibilityRole="button"
              accessibilityLabel={item.title}
            >
              <View style={[styles.iconBox, { backgroundColor: tones[item.tone].bg }]}>
                <AppIcon name={item.icon} color={tones[item.tone].fg} />
              </View>
              <Text style={styles.tileTitle}>{item.title}</Text>
              <Text style={styles.tileCaption}>{item.caption}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.section}>Tài khoản</Text>
        <Card style={styles.account}>
          <AccountRow
            label="Hồ sơ cá nhân"
            icon={{ ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' }}
            onPress={() => router.push('/profile')}
          />
          <AccountRow
            label="Đổi mật khẩu"
            icon={{ ios: 'lock.fill', android: 'lock', web: 'lock' }}
            onPress={() => router.push('/change-password')}
          />
          <AccountRow
            label={loggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
            icon={{
              ios: 'rectangle.portrait.and.arrow.right',
              android: 'logout',
              web: 'logout',
            }}
            danger
            onPress={() => {
              if (!loggingOut) void handleLogout();
            }}
          />
        </Card>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 32 },
  header: { paddingHorizontal: 24, paddingBottom: 64, gap: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  headerText: { flex: 1 },
  date: { fontSize: 15, color: colors.onBrandMuted },
  greeting: { marginTop: 6, fontSize: 18, color: colors.onBrandMuted },
  name: { fontSize: 26, fontWeight: '800', color: colors.onBrand },
  tagline: { fontSize: 16, lineHeight: 23, color: colors.onBrandMuted },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brandGlow,
    borderWidth: 1.5,
    borderColor: colors.onBrandMuted,
  },
  avatarText: { fontSize: 18, fontWeight: '800', color: colors.onBrand },
  body: { marginTop: -44, paddingHorizontal: 20, gap: 14 },
  uas7: { gap: 12, padding: 18 },
  uas7Head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 18, fontWeight: '700', color: colors.ink },
  scoreRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  score: { fontSize: 40, fontWeight: '800', color: colors.ink },
  scoreMax: { fontSize: 20, fontWeight: '600', color: colors.ink3 },
  pill: {
    overflow: 'hidden',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radius.pill,
    fontSize: 16,
    fontWeight: '700',
  },
  track: {
    height: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.line2,
    overflow: 'hidden',
  },
  bar: { height: '100%', borderRadius: radius.pill },
  muted: { fontSize: 16, lineHeight: 22, color: colors.ink2 },
  section: { marginTop: 8, fontSize: 18, fontWeight: '700', color: colors.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    gap: 4,
    padding: 16,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    ...shadows.card,
  },
  tileTitle: { marginTop: 8, fontSize: 17, fontWeight: '700', color: colors.ink },
  tileCaption: { fontSize: 15, color: colors.ink2 },
  account: { gap: 0, paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56 },
  rowLabel: { flex: 1, fontSize: 18, color: colors.ink },
  rowDanger: { color: colors.red, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});
