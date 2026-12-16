import {
  formatDecimal,
  selfReportFieldsFor,
  type ClinicalField,
  type MedicalRecordData,
} from '@drmayday/shared';
import { StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from '@/components/primary-button';
import { colors, radius, shadows } from '@/theme';

/** Giá trị đã khai để hiển thị: lựa chọn theo nhãn tiếng Việt, số dùng dấu phẩy thập phân. */
function displayValue(field: ClinicalField, value: string | number | null): string {
  if (value === null || value === '') return 'Chưa khai';
  if (field.type === 'enum') {
    return field.options.find((option) => option.value === value)?.label ?? String(value);
  }
  return typeof value === 'number' ? formatDecimal(value) : value;
}

/**
 * Khối "Thông tin bạn đã khai" (khối `self_report`, D-B31, spec B mục 9.1): nhãn lấy từ bộ mô tả của
 * shared, biểu hiện bệnh chỉ ở hồ sơ mạn. Giá trị là giá trị hiện tại, kể cả khi bác sĩ đã sửa (MT-126).
 * Có `onEdit` (hồ sơ chưa tiếp nhận, `allowed_actions` có `edit`) thì có nút "Sửa" (D-B30).
 */
export function SelfReportSummary({
  record,
  onEdit,
}: {
  record: Pick<MedicalRecordData, 'record_type' | 'self_report'>;
  onEdit?: () => void;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.title}>Thông tin bạn đã khai</Text>
      {selfReportFieldsFor(record.record_type).map((field) => (
        <View key={field.key} style={styles.row}>
          <Text style={styles.label}>{field.label}</Text>
          <Text style={styles.value}>{displayValue(field, record.self_report[field.key])}</Text>
        </View>
      ))}
      {onEdit ? <PrimaryButton title="Sửa" variant="secondary" onPress={onEdit} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 12,
    padding: 16,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    ...shadows.card,
  },
  title: { fontSize: 20, fontWeight: '700' },
  row: { gap: 2 },
  label: { fontSize: 16, color: colors.ink2 },
  value: { fontSize: 18 },
});
