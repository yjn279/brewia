import { StyleSheet, View } from 'react-native';
import type { TasteCount } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { describeHistory, historyLevel, HISTORY_LEVELS, tasteFromCell, TASTE_INDICES } from './taste';

type DotsProps = { counts: readonly TasteCount[]; centers: readonly number[]; disc: number; point: number };

// 9 か所の丸。味わいの図と同じ向き（上が濃い、左が酸味）で、選んだ回数を色の濃さで示し、選んだことのない所は、うすい小さな点にする。
// centers は 3 つの行（か列）の中心、disc は丸の直径、point は点の直径。
function Dots({ counts, centers, disc, point }: DotsProps) {
  const { colors } = useTheme();
  return TASTE_INDICES.flatMap((row) => TASTE_INDICES.map((column) => {
    const level = historyLevel(counts, tasteFromCell(row, column));
    const size = level === 0 ? point : disc;
    return (
      <View key={`${row}-${column}`} style={{
        position: 'absolute', left: centers[column] - size / 2, top: centers[row] - size / 2, width: size, height: size,
        borderRadius: size / 2, overflow: 'hidden', backgroundColor: level === 0 ? colors.tick : colors.accentFaint,
      }}>
        {level > 0 && <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.accent, opacity: (level - 1) / (HISTORY_LEVELS - 1) }]} />}
      </View>
    );
  }));
}

// 味わいの傾向。味わいの図と同じ向きの 2 本の線の上に丸を置き、線の先の外に軸の言葉を置く。読むだけで、全体を 1 つの要素として読み上げる。
export function TasteHistory({ counts }: { counts: readonly TasteCount[] }) {
  const { colors, space, tasteHistory: { figure: { side, ...dots }, line, wordScale } } = useTheme();
  const word = (name: string) => <AppText variant="overline" tone="textMuted" maxScale={wordScale}>{name}</AppText>;
  const axis = { position: 'absolute', backgroundColor: colors.tick } as const;
  const across = (side - line) / 2;
  return (
    <View accessible accessibilityRole="image" accessibilityLanguage="ja-JP" accessibilityLabel="味わいの傾向" accessibilityValue={{ text: describeHistory(counts) }}
      style={{ alignItems: 'center', gap: space.md, paddingTop: space.sm, paddingBottom: space.md }}>
      {word('濃い')}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        {word('酸味')}
        <View style={{ width: side, height: side }}>
          <View style={[axis, { left: across, top: 0, width: line, height: side }]} />
          <View style={[axis, { top: across, left: 0, height: line, width: side }]} />
          <Dots counts={counts} {...dots} />
        </View>
        {word('苦味')}
      </View>
      {word('薄い')}
    </View>
  );
}

// 一覧に添える、味わいの傾向の小さな印。丸だけを置く。読み上げは置かれた場所の値が担う。
export function TasteHistoryMark({ counts }: { counts: readonly TasteCount[] }) {
  const { tasteHistory: { mark: { side, ...dots } } } = useTheme();
  return (
    <View accessibilityElementsHidden style={{ width: side, height: side }}>
      <Dots counts={counts} {...dots} />
    </View>
  );
}
