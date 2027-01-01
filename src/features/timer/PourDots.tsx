import { View } from 'react-native';
import { useTheme } from '@/theme';
import type { PourDot } from './progress';

// 投目の丸の並び。飾りで、読み上げない（何投目かは投目のボタンが告げる）。並びが幅に収まらなければ、丸を縮める。
export function PourDots({ dots }: { dots: readonly PourDot[] }) {
  const { colors, radius, size, space } = useTheme();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', justifyContent: 'center', gap: space.sm }}>
      {dots.map((dot, index) => (
        <View key={index} style={{
          width: dot === 'current' ? size.dotCurrent : size.dot, height: size.dot, flexShrink: 1, borderRadius: radius.full,
          backgroundColor: dot === 'upcoming' ? colors.tick : colors.primary,
        }} />
      ))}
    </View>
  );
}
