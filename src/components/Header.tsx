import type { ReactNode } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { SELF_ID } from '@/domain/people';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Fade } from './Fade';
import { IconButton } from './Icon';
import { useSwipeBack } from './Screen';

type HeaderProps = {
  // menu は、3 つのタブの根の画面。戻る先がないあいだ、左にメニューを開くアイコンを出す。
  menu?: boolean;
  // title はそのものが何かの 1 語。時計のある画面では、選んでいるプリセットの名前だけを出す。spoken は、読み上げだけ言い方を変えるとき。
  title?: string;
  spoken?: string;
  // onBack があると、左に戻るの山形を出し、右へのスワイプでも同じ操作をする。backLabel はその読み上げ。
  onBack?: () => void;
  backLabel?: string;
  backDisabled?: boolean;
  busy?: boolean;
  // children は右に置く、その画面だけの操作のアイコン（IconButton）。2 つまで。
  children?: ReactNode;
};

// 画面と、下から出る面の上端の行。Screen の header に置き、本文を送っても残る。
// 左にメニューか戻るの山形、画面の中央に見出し、右に操作のアイコンを置く。メニューと山形は同じ場所で、薄れて入れ替わる。左右の端のアイコンは、本文の左右の端にそろえる。
export function Header({ menu = false, title, spoken, onBack, backLabel = '戻る', backDisabled, busy, children }: HeaderProps) {
  const { size, space } = useTheme();
  useSwipeBack(onBack === undefined || backDisabled || busy ? null : onBack);
  const edge = space.edge - (size.touch - size.icon) / 2;
  return (
    <View style={{
      flexDirection: 'row', justifyContent: 'space-between', height: size.touch, marginVertical: space.sm, paddingHorizontal: edge,
    }}>
      {menu && (
        <Fade style={{ position: 'absolute', left: edge }}>
          {onBack === undefined && <IconButton icon="menu" label="メニュー" onPress={() => router.push({ pathname: '/people/[id]', params: { id: SELF_ID } })} />}
        </Fade>
      )}
      <Fade>{onBack !== undefined && <IconButton icon="back" label={backLabel} disabled={backDisabled} busy={busy} onPress={onBack} />}</Fade>
      <Fade style={{ position: 'absolute', left: 2 * size.touch, right: 2 * size.touch, height: size.touch, justifyContent: 'center' }}>
        {title !== undefined && <AppText variant="button" accessibilityRole="header" accessibilityLabel={spoken} numberOfLines={1} style={{ textAlign: 'center' }}>{title}</AppText>}
      </Fade>
      <View style={{ flexDirection: 'row' }}>{children}</View>
    </View>
  );
}
