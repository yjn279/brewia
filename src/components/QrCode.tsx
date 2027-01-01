import { useMemo } from 'react';
import { PixelRatio, View } from 'react-native';
import { qrCode } from '../logic/qr';
import { useTheme } from '../theme';

// value（ASCII の URL）の QR コード。明るい板の中央に濃いますで描き、画像として label と読み上げる。
// sample は、まだ読み取れるものがないときの見本。同じ大きさのまま、板を出さずに薄い色で描き、読み上げからは隠す。
export function QrCode({ value, label, sample = false }: { value: string; label?: string; sample?: boolean }) {
  const { colors, qr, radius } = useTheme();
  const color = sample ? colors.faint : qr.module;
  // 横に続くますを 1 つの面にまとめる。ますの間にすき間が出ないよう、境目を画素に合わせる。
  const modules = useMemo(() => {
    const code = qrCode(value);
    const edge = (index: number) => PixelRatio.roundToNearestPixel(((qr.side - 2 * qr.inset) * index) / code.length);
    return code.flatMap((row, y) => row.flatMap((dark, start) => {
      if (!dark || row[start - 1]) return [];
      const next = row.indexOf(false, start);
      const end = next === -1 ? row.length : next;
      return [<View key={`${y}-${start}`} style={{
        position: 'absolute', left: edge(start), top: edge(y), width: edge(end) - edge(start), height: edge(y + 1) - edge(y), backgroundColor: color,
      }} />];
    }));
  }, [value, color, qr]);
  return (
    <View
      accessible={!sample}
      accessibilityElementsHidden={sample}
      accessibilityRole="image"
      accessibilityLanguage="ja-JP"
      accessibilityLabel={label}
      style={{ width: qr.side, height: qr.side, padding: qr.inset, borderRadius: radius.surface, backgroundColor: sample ? undefined : qr.plate }}
    >
      <View>{modules}</View>
    </View>
  );
}
