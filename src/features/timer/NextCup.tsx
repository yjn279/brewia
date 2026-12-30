import { View, useWindowDimensions } from 'react-native';
import { AppText, Button, Icon, useTextScale } from '@/components';
import { useTheme } from '@/theme';
import type { PourMove } from './model';

// 次の一杯の提案の反映。変わる条件は条件の面が、注ぎ方の変更は moves が、名前と矢印と値で示す。
// グラフの左の欄（beside）では、欄の高さいっぱいに、上に変更、下の端にボタンを置く。グラフがなければ、変更の右にボタンを並べ、変更もなければボタンを幅いっぱいにする。大きな文字では、どちらも変更をボタンの上に置く。
export function NextCup({ moves, beside, onApply }: { moves: readonly PourMove[]; beside: boolean; onApply: () => void }) {
  const { layout, pourGraph, space } = useTheme();
  const { fontScale } = useWindowDimensions();
  const scale = useTextScale('caption');
  const inRow = !beside && moves.length > 0 && fontScale < layout.stackFontScale;
  return (
    <View style={inRow ? { flexDirection: 'row', alignItems: 'center', gap: space.md } : { flexGrow: 1, gap: space.sm }}>
      {moves.length > 0 && (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ paddingLeft: space.lg }, inRow && { width: pourGraph.aside }]}>
          {moves.map(({ name, direction, amount }) => (
            <View key={name} style={{ flexDirection: 'row', alignItems: 'center', gap: space.hair }}>
              <AppText variant="caption" tone="accent" numberOfLines={1} adjustsFontSizeToFit>{name}</AppText>
              <Icon name={direction} tone="accent" size="mark" scale={scale} />
              <AppText variant="overline" tone="accent" style={{ flexShrink: 0 }}>{amount}</AppText>
            </View>
          ))}
        </View>
      )}
      <Button label="反映" accessibilityLabel="提案を反映" tone="accentSurface" size="small" onPress={onApply} style={inRow ? { flex: 1 } : { marginTop: 'auto' }} />
    </View>
  );
}
