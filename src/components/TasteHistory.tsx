import { StyleSheet, View } from 'react-native';
import type { TasteCount } from '@/domain/types';
import { useTheme } from '../theme';
import { describeHistory, historyLevel, HISTORY_LEVELS, tasteFromCell, TASTE_INDICES } from './taste';
import { Plane } from './TasteMap';

// 9 か所の丸。味わいの図と同じ向き（上が濃い、左が酸味）で、選んだ回数を色の濃さで示し、選んだことのない所は、うすい小さな点にする。
// centers は 3 つの行（か列）の中心、disc は丸の直径、point は点の直径。
function Dots({ counts, centers, disc, point }: { counts: readonly TasteCount[]; centers: readonly number[]; disc: number; point: number }) {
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

// 味わいの傾向。味わいの図と同じ平面に、丸を置く。読むだけで、全体を 1 つの要素として読み上げる。
export function TasteHistory({ counts }: { counts: readonly TasteCount[] }) {
  const { tasteMap: { point } } = useTheme();
  return (
    <View accessible accessibilityRole="image" accessibilityLanguage="ja-JP" accessibilityLabel="味わいの傾向" accessibilityValue={{ text: describeHistory(counts) }}>
      <Plane chosen={null} bare>{({ centers, disc }) => <Dots counts={counts} centers={centers} disc={disc} point={point} />}</Plane>
    </View>
  );
}

// 一覧に添える、味わいの傾向の小さな印。丸だけを置く。読み上げは置かれた場所の値が担う。
export function TasteHistoryMark({ counts }: { counts: readonly TasteCount[] }) {
  const { tasteHistory: { side, ...dots } } = useTheme();
  return <View accessibilityElementsHidden style={{ width: side, height: side }}><Dots counts={counts} {...dots} /></View>;
}
