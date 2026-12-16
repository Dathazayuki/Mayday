import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { colors, radius, shadows } from '@/theme';

type ButtonVariant = 'primary' | 'secondary' | 'danger';

interface PrimaryButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  /** Khoá nút (không đổi nhãn), VD: khi một thao tác khác đang chạy. */
  disabled?: boolean;
}

export function PrimaryButton({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
}: PrimaryButtonProps) {
  const look = variants[variant];
  const inactive = loading || disabled;
  return (
    <Pressable
      style={({ pressed }) => [
        styles.button,
        look.container,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
    >
      {loading ? (
        <ActivityIndicator color={look.textColor} />
      ) : (
        <Text style={[styles.text, { color: look.textColor }]}>{title}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 56,
    paddingHorizontal: 20,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  disabled: { opacity: 0.5 },
  text: { fontSize: 18, fontWeight: '700' },
});

const outlined = {
  borderWidth: 1.5,
  borderColor: colors.line,
  backgroundColor: colors.surface,
} as const;

// Mỗi biến thể gồm kiểu khung và màu chữ (cũng là màu vòng quay khi đang tải).
const variants = {
  primary: {
    container: { backgroundColor: colors.primary, ...shadows.card, shadowColor: colors.primary },
    textColor: colors.onBrand,
  },
  secondary: { container: outlined, textColor: colors.primary },
  danger: { container: { ...outlined, borderColor: colors.redWeak }, textColor: colors.red },
} as const;
