import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';

// 見出しを付けたまとまり。
export function Section({ title, children }: { title: string; children: ReactNode }) {
  const { space } = useTheme();
  return (
    <View style={{ gap: space.sm }}>
      <AppText variant="overline" tone="textMuted" accessibilityRole="header" style={{ paddingLeft: space.face }}>{title}</AppText>
      <View>{children}</View>
    </View>
  );
}
