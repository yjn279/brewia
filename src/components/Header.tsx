import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Fade } from './Fade';
import { IconButton } from './Icon';

type HeaderProps = {
  // tab は、3 つのタブの画面の名前。渡すと、戻る先がないあいだ、左端にアプリの名前を出す。読み上げでは、アプリの名前の代わりに tab を画面の見出しとして読む。
  tab?: string;
  // title はそのものが何かの 1 語。時計のある画面では、選んでいるプリセットの名前だけを出す。spoken は、読み上げだけ言い方を変えるとき。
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
// 左に戻るの山形かアプリの名前、画面の中央に見出し、右に操作のアイコンを置く。左右の端は、本文の左右の端にそろえる。
export function Header({ tab, title, spoken, onBack, backLabel = '戻る', backDisabled, busy, children }: HeaderProps) {
  const { size, space } = useTheme();
  // 見出しの左右に空ける幅。アプリの名前があれば、その右に続く見出しと離す。
  const side = 2 * size.touch + (tab === undefined ? space.none : space.edge);
  return (
    <View style={{
      flexDirection: 'row', justifyContent: 'space-between', height: size.touch, marginVertical: space.sm, paddingHorizontal: space.edge - (size.touch - size.icon) / 2,
    }}>
      {tab !== undefined && (
        <Fade style={{ position: 'absolute', left: space.edge, height: size.touch, justifyContent: 'center' }}>
          {onBack === undefined && <AppText variant="brand" accessibilityRole="header" accessibilityLabel={tab}>Brewia</AppText>}
        </Fade>
      )}
      <Fade>{onBack !== undefined && <IconButton icon="back" label={backLabel} disabled={backDisabled} busy={busy} onPress={onBack} />}</Fade>
      <Fade style={{ position: 'absolute', left: side, right: side, height: size.touch, justifyContent: 'center' }}>
        {title !== undefined && <AppText variant="button" accessibilityRole="header" accessibilityLabel={spoken} numberOfLines={1} style={{ textAlign: 'center' }}>{title}</AppText>}
      </Fade>
      <View style={{ flexDirection: 'row' }}>{children}</View>
    </View>
  );
}
