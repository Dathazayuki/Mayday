import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius } from '@/theme';

/**
 * Đầu màn màu thương hiệu (Trang chủ, Đăng nhập): nền primaryDeep, hai vòng tròn trang trí mờ, bo hai góc
 * dưới. Nội dung đặt bên trong; thẻ phía dưới có thể kéo lên đè mép bằng margin âm.
 */
export function BrandHeader({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.header, style]}>
      <View style={[styles.glow, styles.glowTop]} />
      <View style={[styles.glow, styles.glowBottom]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    overflow: 'hidden',
    backgroundColor: colors.primaryDeep,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
  },
  glow: { position: 'absolute', borderRadius: 999, backgroundColor: colors.brandGlow },
  glowTop: { width: 220, height: 220, top: -90, right: -60 },
  glowBottom: { width: 160, height: 160, bottom: -90, left: -40 },
});
