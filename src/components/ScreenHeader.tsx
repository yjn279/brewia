import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { IconButton } from './Icon';

// 一覧と、下から出る面の上端。画面の見出しと、右に置くアイコンのボタン。アイコンの右端を本文の右端にそろえる。
export function ScreenTitle({ title, action }: { title?: string; action?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: theme.size.touch, marginTop: theme.space.sm, marginBottom: theme.space.md }}>
      <AppText variant="title" accessibilityRole="header">{title ?? ''}</AppText>
      <View style={{ marginRight: (theme.size.icon - theme.size.touch) / 2 }}>{action}</View>
    </View>
  );
}

// 戻るのある画面の上端。左に戻るの山形、中央に日時、右に操作のアイコン。本文とともにスクロールする。
export function BackBar({ label = '戻る', onBack, disabled, children, action }: {
  label?: string; onBack: () => void; disabled?: boolean; children?: ReactNode; action?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: -theme.space.md, marginBottom: theme.space.sm }}>
      <IconButton icon="back" label={label} tone="text" disabled={disabled} onPress={onBack} />
      {children}
      {action ?? <View style={{ width: theme.size.touch }} />}
    </View>
  );
}
