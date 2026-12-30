import { Fragment } from 'react';
import { Text, View, useWindowDimensions, type TextProps } from 'react-native';
import { useTheme, type TextTone, type TypographyName } from '../theme';
import { nameLines } from './name';

type AppTextProps = Omit<TextProps, 'allowFontScaling' | 'maxFontSizeMultiplier'> & {
  variant?: TypographyName;
  tone?: TextTone;
  // oneLine は標準の大きさで 1 行に収める。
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

// 拡大の上限は文字の種類ごとに規則で決める。日本語は iOS の標準の禁則で折り返す。
export function AppText({ variant = 'body', tone = 'text', oneLine = false, name = false, maxLines, maxScale, style, children, ...props }: AppTextProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const large = fontScale >= theme.layout.stackFontScale;
  const fitted = name && large;
  if (fitted && typeof children !== 'string') throw new TypeError('名前の文字は文字列にしてください。');
  const lines = fitted ? nameLines(children as string, theme.layout.nameFitLength, maxLines) : null;
  const text = (content: TextProps['children'], numberOfLines: number | undefined, fit: boolean | undefined) => (
    <Text
      accessibilityRole="text"
      accessibilityLanguage="ja-JP"
      lineBreakStrategyIOS="standard"
      {...props}
      numberOfLines={numberOfLines}
      adjustsFontSizeToFit={fit}
      allowFontScaling
      maxFontSizeMultiplier={maxScale ?? theme.maxFontScale[variant]}
      style={[theme.typography[variant], { color: theme.colors[tone], flexShrink: 1 }, style]}
    >
      {content}
    </Text>
  );
  // 行ごとに 1 行の文字にして、行に入らない語をその行だけで縮める（複数行の 1 つの文字では、隠れた行を iOS が縮める理由と見なさない）。
  if (lines && lines.length > 0) return <View style={{ flexShrink: 1 }}>{lines.map((line, index) => <Fragment key={index}>{text(line, 1, true)}</Fragment>)}</View>;
  return text(children, oneLine && !large ? 1 : fitted ? maxLines : props.numberOfLines, props.adjustsFontSizeToFit);
}
