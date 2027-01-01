import { View } from 'react-native';
import { AppText } from '@/components';
import { CellSurface } from '@/components/Cell';
import { useTheme } from '@/theme';

// 計測中の面。いま目安にする累計湯量 water だけを大きく出す。注いでいる間（pouring）は本文の色、待っている間は控えめな色。
export function Amount({ water, pouring }: { water: number; pouring: boolean }) {
  const { size, space } = useTheme();
  const tone = pouring ? 'text' : 'textMuted';
  return (
    <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="目安の累計湯量" accessibilityValue={{ text: `${water} グラム` }}
      style={{ height: size.card, flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}>
      <CellSurface />
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.inset }}>
        <AppText variant="amount" tone={tone}>{water}</AppText>
        <AppText variant="amountUnit" tone={tone}>g</AppText>
      </View>
    </View>
  );
}
