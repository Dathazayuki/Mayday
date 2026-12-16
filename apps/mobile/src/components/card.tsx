import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, shadows } from '@/theme';

/** Thẻ nội dung của app: nền trắng, bo góc, bóng mềm. `raised`: bóng đậm hơn (thẻ đè lên đầu màn). */
export function Card({
  children,
  raised = false,
  style,
}: {
  children: ReactNode;
  raised?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.card, raised ? shadows.raised : shadows.card, style]}>{children}</View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 8,
    padding: 16,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
});
