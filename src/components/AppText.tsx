import { Fragment, useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Text, View, useWindowDimensions, type HostInstance, type TextProps } from 'react-native';
import { useTheme, type TextTone, type TypographyName } from '../theme';
import { nameLines } from './name';

type AppTextProps = Omit<TextProps, 'allowFontScaling' | 'maxFontSizeMultiplier'> & {
  variant?: TypographyName;
  tone?: TextTone;
  // oneLine は標準の大きさで、横に並ぶものの残りの幅の 1 行に収める。入らなければ caption の大きさまで縮め、それでも入らなければ末尾を省く。
  oneLine?: boolean;
  // name は豆や国のように長さの決まらない名前。大きな文字では語の間でだけ行を分け、行に入らない語は入るまで文字を縮める。
  // 長すぎる行になる名前（theme の nameFitLength）は縮めず、標準の禁則で折り返す。
  // maxLines は大きな文字での行数の上限。語が多いときは隣り合う語を同じ行にまとめる。
  name?: boolean;
  maxLines?: number;
  // maxScale は拡大の上限を、文字の種類ごとの上限（theme の maxFontScale）に代えて決めるとき。
  maxScale?: number;
};

// 文字の種類ごとの、端末の設定に対する実際の拡大の倍率（上限 maxFontScale か、代わりに渡す maxScale で止めたもの）。文字に添える印の大きさをそろえるときに使う。
export function useTextScale(variant: TypographyName, maxScale?: number): number {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const max = maxScale ?? theme.maxFontScale[variant];
  return max === 0 ? fontScale : Math.min(fontScale, max);
}

// 1 行の文字の、末尾を省かずに測るための幅。
const MAX_LINE_WIDTH = 10_000;

// 1 行の文字 children を、残りの幅に合わせて描く。least は縮める下限の倍率で、そこまで縮めても入らなければ、cut を true にして描く。
// iOS では、文字を縮める仕組み（adjustsFontSizeToFit）に下限を渡せないので、縮める前の幅を測って決める。
function OneLine({ least, children }: { least: number; children: (cut: boolean) => ReactNode }) {
  const { opacity } = useTheme();
  const place = useRef<HostInstance>(null);
  const whole = useRef<HostInstance>(null);
  const [cut, setCut] = useState(false);
  const measure = useCallback(() => {
    if (place.current && whole.current) setCut(whole.current.getBoundingClientRect().width * least > place.current.getBoundingClientRect().width);
  }, [least]);
  useLayoutEffect(measure);
  return (
    <View ref={place} onLayout={measure} style={{ flex: 1 }}>
      {children(cut)}
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', width: MAX_LINE_WIDTH, flexDirection: 'row', opacity: opacity.hidden }}>
        <View ref={whole}>{children(false)}</View>
      </View>
    </View>
  );
}

// 拡大の上限は文字の種類ごとに規則で決める。日本語は iOS の標準の禁則で折り返す。
export function AppText({ variant = 'body', tone = 'text', oneLine = false, name = false, maxLines, maxScale, style, children, ...props }: AppTextProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const large = fontScale >= theme.layout.stackFontScale;
  const fitted = name && large;
  if (fitted && typeof children !== 'string') throw new TypeError('名前の文字は文字列にしてください。');
  const lines = fitted ? nameLines(children as string, theme.layout.nameFitLength, maxLines) : null;
  const text = (content: TextProps['children'], numberOfLines: number | undefined, fit: boolean | undefined, fontSize = theme.typography[variant].fontSize) => (
    <Text
      accessibilityRole="text"
      accessibilityLanguage="ja-JP"
      lineBreakStrategyIOS="standard"
      {...props}
      numberOfLines={numberOfLines}
      adjustsFontSizeToFit={fit}
      allowFontScaling
      maxFontSizeMultiplier={maxScale ?? theme.maxFontScale[variant]}
      style={[theme.typography[variant], { fontSize, color: theme.colors[tone], flexShrink: 1 }, style]}
    >
      {content}
    </Text>
  );
  // 行ごとに 1 行の文字にして、行に入らない語をその行だけで縮める（複数行の 1 つの文字では、隠れた行を iOS が縮める理由と見なさない）。
  if (lines && lines.length > 0) return <View style={{ flexShrink: 1 }}>{lines.map((line, index) => <Fragment key={index}>{text(line, 1, true)}</Fragment>)}</View>;
  const small = theme.typography.caption.fontSize;
  if (oneLine && !large) return <OneLine least={small / theme.typography[variant].fontSize}>{(cut) => text(children, 1, !cut, cut ? small : undefined)}</OneLine>;
  return text(children, fitted ? maxLines : props.numberOfLines, props.adjustsFontSizeToFit);
}
