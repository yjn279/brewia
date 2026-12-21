import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { IconButton } from './Icon';

type ScreenHeaderProps = {
  // title は画面の唯一の見出し。省くと、戻ると操作のボタンの行だけになる。
  title?: string;
  // label は戻る操作の読み上げ。画面には山形だけを出す。
  back?: { label: string; onPress: () => void; disabled?: boolean };
  // actions は画面の上端の右に置くアイコンボタン。
  actions?: ReactNode;
};

// 本文とともにスクロールする。戻るがあれば、山形と操作のボタンを上端の 1 行に並べ、見出しはその下に置く。
// 戻るがなければ、見出しと操作のボタンを 1 行に並べる。
export function ScreenHeader({ title, back, actions }: ScreenHeaderProps) {
  const theme = useTheme();
  const heading = title === undefined ? null : <AppText variant="title" accessibilityRole="header" style={{ flexGrow: 1, flexShrink: 1 }}>{title}</AppText>;
  const actionRow = actions && <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.xs }}>{actions}</View>;
  if (!back) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.sm, minHeight: theme.size.touch }}>
        {heading}
        {actionRow}
      </View>
    );
  }
  return (
    <View style={{ gap: theme.space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginLeft: -theme.space.sm }}>
        <IconButton icon="back" label={back.label} disabled={back.disabled} onPress={back.onPress} style={{ alignItems: 'flex-start', paddingLeft: theme.space.sm }} />
        {actionRow}
      </View>
      {heading}
    </View>
  );
}
