import { StyleSheet, View } from 'react-native';
import type { TasteCount } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { describeHistory, historyLevel, HISTORY_LEVELS, tasteFromCell, TASTE_INDICES } from './taste';

const END = TASTE_INDICES.length - 1;

// 味わいの図と同じ向き（上が濃い、左が酸味）の、3×3 のます。選んだ回数を色の濃さで示し、選んだことのないますは、うすい地の色にする。
// side は一辺で、入らなければ縮む。gap はますの間、outer は外側の 4 つの角、inner はほかの角の丸み。
function Tiles({ counts, side, gap, outer, inner }: { counts: readonly TasteCount[]; side: number; gap: number; outer: number; inner: number }) {
  const { colors } = useTheme();
  return (
    <View style={{ width: side, aspectRatio: 1, flexShrink: 1, gap }}>
      {TASTE_INDICES.map((row) => (
        <View key={row} style={{ flex: 1, flexDirection: 'row', gap }}>
          {TASTE_INDICES.map((column) => {
            const level = historyLevel(counts, tasteFromCell(row, column));
            const corner = (y: number, x: number) => (row === y && column === x ? outer : inner);
            return (
              <View key={column} style={{
                flex: 1, overflow: 'hidden', backgroundColor: level === 0 ? colors.surfacePressed : colors.accentFaint,
                borderTopLeftRadius: corner(0, 0), borderTopRightRadius: corner(0, END), borderBottomLeftRadius: corner(END, 0), borderBottomRightRadius: corner(END, END),
              }}>
                {level > 0 && <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.accent, opacity: (level - 1) / (HISTORY_LEVELS - 1) }]} />}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

// これまでの味わい。ますの外側に、軸の言葉を置く。読むだけで、全体を 1 つの要素として読み上げる。
export function TasteHistory({ counts }: { counts: readonly TasteCount[] }) {
  const { radius, space, tasteHistory: { tile }, tasteMap } = useTheme();
  const word = (text: string) => <AppText variant="overline" tone="textMuted" maxScale={tasteMap.word.scale} style={{ flexShrink: 0 }}>{text}</AppText>;
  return (
    <View accessible accessibilityRole="image" accessibilityLanguage="ja-JP" accessibilityLabel="これまでの味わい" accessibilityValue={{ text: describeHistory(counts) }}
      style={{ alignItems: 'center', gap: space.xs }}>
      {word('濃い')}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        {word('酸味')}
        <Tiles counts={counts} side={3 * tile + 2 * space.xs} gap={space.xs} outer={radius.outer} inner={radius.inner} />
        {word('苦味')}
      </View>
      {word('薄い')}
    </View>
  );
}

// 一覧に添える、これまでの味わいの小さな印。同じますを縮めたもの。読み上げは置かれた場所の値が担う。
export function TasteHistoryMark({ counts }: { counts: readonly TasteCount[] }) {
  const { radius, space, tasteHistory: { markCorner }, tasteMark: { side } } = useTheme();
  return <View accessibilityElementsHidden><Tiles counts={counts} side={side} gap={space.hair} outer={radius.inner} inner={markCorner} /></View>;
}
