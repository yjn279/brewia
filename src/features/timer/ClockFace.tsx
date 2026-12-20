import { View } from 'react-native';
import { AppText } from '@/components';
import { useTheme } from '@/theme';

// タイマー画面の主役の数字。計測前も計測中も同じ大きさで、細身の等幅の数字で見せる。
export function ClockFace({ text, caption, label }: { text: string; caption?: string; label: string }) {
  const theme = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: theme.space.xs }}>
      {caption && <AppText variant="overline" tone="textMuted">{caption}</AppText>}
      <AppText variant="clock" numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={label} style={{ textAlign: 'center', alignSelf: 'stretch' }}>{text}</AppText>
    </View>
  );
}
