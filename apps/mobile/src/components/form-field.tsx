import { useState } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { colors, radius } from '@/theme';

interface FormFieldProps extends TextInputProps {
  label: string;
  error?: string | null;
}

/** Ô nhập có nhãn; viền màu thương hiệu khi đang nhập, viền đỏ và dòng lỗi khi sai. */
export function FormField({ label, error, style, onFocus, onBlur, ...inputProps }: FormFieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.ink3}
        {...inputProps}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        style={[
          styles.input,
          focused ? styles.inputFocused : null,
          error ? styles.inputError : null,
          inputProps.editable === false ? styles.inputDisabled : null,
          style,
        ]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 18, fontWeight: '600', color: colors.ink },
  input: {
    minHeight: 56,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    fontSize: 18,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  inputFocused: { borderColor: colors.primary },
  inputDisabled: { backgroundColor: colors.line2, color: colors.ink3 },
  inputError: { borderColor: colors.red },
  error: { fontSize: 18, color: colors.red },
});
