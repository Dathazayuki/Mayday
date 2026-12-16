import { StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme';

/** Logo DrMayDay: ô bo góc có dấu cộng y tế (vẽ bằng View), kèm chữ khi `withText`. `light`: trên nền thương hiệu. */
export function BrandMark({
  size = 44,
  withText = false,
  light = false,
}: {
  size?: number;
  withText?: boolean;
  light?: boolean;
}) {
  const bar = Math.round(size * 0.12);
  const length = Math.round(size * 0.52);
  return (
    <View style={styles.row} accessibilityRole="image" accessibilityLabel="DrMayDay">
      <View
        style={[
          styles.mark,
          { width: size, height: size, borderRadius: size * 0.3 },
          light ? styles.markLight : styles.markBrand,
        ]}
      >
        <View style={[styles.bar, { width: length, height: bar, borderRadius: bar }]} />
        <View style={[styles.bar, { width: bar, height: length, borderRadius: bar }]} />
      </View>
      {withText && (
        <Text style={[styles.text, light && styles.textLight]}>
          Dr<Text style={light ? styles.textLightAccent : styles.textAccent}>MayDay</Text>
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mark: { alignItems: 'center', justifyContent: 'center' },
  markBrand: { backgroundColor: colors.primary },
  markLight: { backgroundColor: colors.brandGlow, borderWidth: 1, borderColor: colors.brandGlow },
  bar: { position: 'absolute', backgroundColor: colors.onBrand },
  text: { fontSize: 24, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  textAccent: { color: colors.primary },
  textLight: { color: colors.onBrand },
  textLightAccent: { color: colors.onBrandMuted },
});
