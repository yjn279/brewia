import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Spinner } from './Icon';

// 見出しを付けたまとまり。busy は、中の操作で始めた処理を待っていることで、長引いたら見出しの右端に回る印を出す。
export function Section({ title, busy = false, children }: { title: string; busy?: boolean; children: ReactNode }) {
  const { size, space } = useTheme();
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <AppText variant="caption" tone="textMuted" accessibilityRole="header">{title}</AppText>
        {/* 回る印は見出しより高いので、高さのない場所に重ね、下のものを動かさない。 */}
        {busy && <Spinner tone="textMuted"><View style={{ width: size.iconSmall }} /></Spinner>}
      </View>
      {children}
    </View>
  );
}
