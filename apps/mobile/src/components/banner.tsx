import { StyleSheet, Text } from 'react-native';
import { colors } from '@/theme';

type BannerTone = 'error' | 'success';

export function Banner({ tone, message }: { tone: BannerTone; message: string }) {
  return (
    <Text style={[styles.banner, tone === 'error' ? styles.error : styles.success]}>{message}</Text>
  );
}

const styles = StyleSheet.create({
  banner: {
    fontSize: 18,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderLeftWidth: 4,
    overflow: 'hidden',
  },
  error: { color: colors.red, backgroundColor: colors.redWeak, borderLeftColor: colors.red },
  success: {
    color: colors.green,
    backgroundColor: colors.greenWeak,
    borderLeftColor: colors.green,
  },
});
