import type { SymbolViewProps } from 'expo-symbols';
import { StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '@/components/app-icon';
import { colors, radius } from '@/theme';

const DEFAULT_ICON: SymbolViewProps['name'] = { ios: 'tray', android: 'inbox', web: 'inbox' };

/** Trạng thái trống của một màn hoặc một mục: icon trong vòng tròn màu nhạt + lời nhắn. */
export function EmptyNote({
  message,
  icon = DEFAULT_ICON,
}: {
  message: string;
  icon?: SymbolViewProps['name'];
}) {
  return (
    <View style={styles.box}>
      <View style={styles.icon}>
        <AppIcon name={icon} size={28} />
      </View>
      <Text style={styles.text}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', gap: 12, paddingVertical: 28, paddingHorizontal: 16 },
  icon: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryWeak,
  },
  text: { fontSize: 18, lineHeight: 25, color: colors.ink2, textAlign: 'center' },
});
