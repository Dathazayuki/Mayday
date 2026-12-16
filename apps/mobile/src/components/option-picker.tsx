import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '@/theme';

interface OptionPickerProps<T extends string> {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T | null;
  /** Bấm lại lựa chọn đang chọn thì trả về null (bỏ chọn). */
  onChange: (value: T | null) => void;
}

export function OptionPicker<T extends string>({
  label,
  options,
  value,
  onChange,
}: OptionPickerProps<T>) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.options}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              style={[styles.option, selected && styles.optionSelected]}
              onPress={() => onChange(selected ? null : option.value)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 18, fontWeight: '600', color: colors.ink },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    minHeight: 56,
    minWidth: 96,
    paddingHorizontal: 16,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionSelected: { borderColor: colors.primary, backgroundColor: colors.primaryWeak },
  optionText: { fontSize: 18, color: colors.ink },
  optionTextSelected: { color: colors.primary, fontWeight: '700' },
});
