import { View, useWindowDimensions } from 'react-native';
import { AppText } from '@/components';
import { useTheme } from '@/theme';

// タイマー画面の主役の数字。計測前も計測中も同じ大きさで見せる。高さの低い画面では小さくする。
export function ClockFace({ text, caption, label }: { text: string; caption?: string; label: string }) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  return (
    <View style={{ alignItems: 'center', gap: theme.space.xs }}>
      {caption && <AppText variant="overline" tone="textMuted">{caption}</AppText>}
      <AppText variant={height < theme.layout.compactHeight ? 'clockCompact' : 'clock'} numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={label} style={{ textAlign: 'center', alignSelf: 'stretch' }}>{text}</AppText>
    </View>
  );
}
