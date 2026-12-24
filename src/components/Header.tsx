import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Fade } from './Fade';
import { IconButton } from './Icon';

type HeaderProps = {
  // title はそのものが何かの 1 語。時計のある画面では省く。spoken は、読み上げだけ言い方を変えるとき。
  title?: string;
  spoken?: string;
  // onBack があると、左に戻るの山形を出す。backLabel はその読み上げ。
  onBack?: () => void;
  backLabel?: string;
  backDisabled?: boolean;
  busy?: boolean;
  // children は右に置く、その画面全体への操作のアイコン（IconButton）。2 つまで。
  children?: ReactNode;
};

// 画面と、下から出る面の上端の行。Screen の header に置き、本文を送っても残る。
// 左に戻るの山形、画面の中央に見出し、右に操作のアイコンを置く。左右の端のアイコンは、本文の左右の端にそろえる。
export function Header({ title, spoken, onBack, backLabel = '戻る', backDisabled, busy, children }: HeaderProps) {
  const { size, space } = useTheme();
  return (
    <View style={{
      flexDirection: 'row', justifyContent: 'space-between', height: size.touch, marginVertical: space.sm, paddingHorizontal: space.edge - (size.touch - size.icon) / 2,
    }}>
      <Fade>{onBack !== undefined && <IconButton icon="back" label={backLabel} disabled={backDisabled} busy={busy} onPress={onBack} />}</Fade>
      {title !== undefined && (
        <View pointerEvents="none" style={{ position: 'absolute', left: 2 * size.touch, right: 2 * size.touch, height: size.touch, justifyContent: 'center' }}>
          <AppText variant="button" accessibilityRole="header" accessibilityLabel={spoken} numberOfLines={1} style={{ textAlign: 'center' }}>{title}</AppText>
        </View>
      )}
      <View style={{ flexDirection: 'row' }}>{children}</View>
    </View>
  );
}
