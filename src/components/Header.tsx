import { Children, type ComponentProps, type ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Fade } from './Fade';
import { GlassContext, GlassFade } from './Glass';
import { IconButton } from './Icon';
import { useSwipeBack } from './Screen';

type HeaderProps = {
  // title はそのものが何かの 1 語。spoken は、読み上げだけ言い方を変えるとき。
  title?: string;
  spoken?: string;
  // onBack があると、左に戻るの山形を出し、右へのスワイプでも同じ操作をする。backLabel はその読み上げ。
  onBack?: () => void;
  backLabel?: string;
  backDisabled?: boolean;
  busy?: boolean;
  // leading は、戻る先のない画面の左端に、山形と同じ位置で置く操作（IconButton）。
  leading?: ReactNode;
  // children は右に置く、その画面だけの操作のアイコン（IconButton）。2 つまで。
  children?: ReactNode;
};

// 上端の行の中央の 1 行。below は、行の下に置くもの（投目の印）が上端の行の中で使う高さ。
// 拡大は、行の高さが残りの高さより少し低いところで止める（超えると、iOS は字だけを読めない大きさまで縮める）。
export function HeaderTitle({ below, ...props }: Pick<ComponentProps<typeof AppText>, 'children' | 'accessibilityRole' | 'accessibilityLabel'> & { below?: number }) {
  const { size, space, typography } = useTheme();
  return <AppText {...props} variant="button" numberOfLines={1} adjustsFontSizeToFit maxScale={(size.touch - (below ?? space.hair)) / typography.button.lineHeight} style={{ textAlign: 'center' }} />;
}

// 画面と、下から出る面の上端の行。Screen の header に置き、本文を送っても残る。
// 左に戻るの山形（か leading）、画面の中央に見出し、右に操作のアイコンを置く。左右の端のボタンは、円の外側を本文の左右の端にそろえる。
export function Header({ title, spoken, onBack, backLabel = '戻る', backDisabled, busy, leading = false, children }: HeaderProps) {
  const { size, space } = useTheme();
  // 見出しの左右に空ける幅。中央に置くので、右に並ぶボタンの幅を、両側に同じだけ空ける。
  const aside = space.edge + Math.max(1, Children.toArray(children).length) * (size.touch + space.sm);
  useSwipeBack(onBack === undefined || backDisabled || busy ? null : onBack);
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', height: size.touch, marginTop: space.headerTop, marginBottom: space.sm, paddingHorizontal: space.edge }}>
      <GlassFade>{onBack !== undefined ? <IconButton icon="back" label={backLabel} disabled={backDisabled} busy={busy} onPress={onBack} /> : leading}</GlassFade>
      <Fade style={{ position: 'absolute', left: aside, right: aside, height: size.touch, justifyContent: 'center' }}>
        {title !== undefined && <HeaderTitle accessibilityRole="header" accessibilityLabel={spoken}>{title}</HeaderTitle>}
      </Fade>
      <View style={{ flexDirection: 'row', gap: space.sm }}><GlassContext value={true}>{children}</GlassContext></View>
    </View>
  );
}
