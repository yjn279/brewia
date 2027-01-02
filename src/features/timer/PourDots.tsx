import { View } from 'react-native';
import { useTheme } from '@/theme';
import { dotSizes, type PourDot } from './progress';

// 投目の印の並び。飾りで、読み上げない（何投目かは上端の行の読み上げと投目のボタンが告げる）。width に収まらなければ、丸と間を縮める。
export function PourDots({ dots, width }: { dots: readonly PourDot[]; width: number }) {
  const { colors, radius, size, space } = useTheme();
  const { dot, current, gap } = dotSizes(dots.length, width, { dot: size.dot, current: size.dotCurrent, gap: space.sm });
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', justifyContent: 'center', gap }}>
      {dots.map((state, index) => (
        <View key={index} style={{ width: state === 'current' ? current : dot, height: dot, borderRadius: radius.full, backgroundColor: state === 'upcoming' ? colors.tick : colors.primary }} />
      ))}
    </View>
  );
}
