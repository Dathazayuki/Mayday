import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { colors } from '@/theme';

/**
 * Icon của app: SF Symbols trên iOS, Material Symbols trên Android và web (như icon của thanh tab).
 * Chỉ trang trí, không nhận tiêu điểm trợ năng.
 */
export function AppIcon({
  name,
  size = 22,
  color = colors.primary,
}: {
  name: SymbolViewProps['name'];
  size?: number;
  color?: string;
}) {
  return (
    <SymbolView
      name={name}
      size={size}
      tintColor={color}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    />
  );
}
