import { Text, useWindowDimensions, type TextProps } from 'react-native';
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
};

// 文字の種類ごとの、端末の設定に対する実際の拡大の倍率（上限 maxFontScale で止めたもの）。文字に添える印の大きさをそろえるときに使う。
export function useTextScale(variant: TypographyName): number {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const max = theme.maxFontScale[variant];
  return max === 0 ? fontScale : Math.min(fontScale, max);
}

// 拡大の上限は文字の種類ごとに規則で決める。日本語は iOS の標準の禁則で折り返す。
export function AppText({ variant = 'body', tone = 'text', oneLine = false, name = false, maxLines, style, children, ...props }: AppTextProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const large = fontScale >= theme.layout.stackFontScale;
  const fitted = name && large;
  if (fitted && typeof children !== 'string') throw new TypeError('名前の文字は文字列にしてください。');
  const lines = fitted ? nameLines(children as string, theme.layout.nameFitLength, maxLines) : null;
  return (
    <Text
      accessibilityRole="text"
      accessibilityLanguage="ja-JP"
      lineBreakStrategyIOS="standard"
      {...props}
      numberOfLines={lines ? Math.max(lines.length, 1) : oneLine && !large ? 1 : fitted ? maxLines : props.numberOfLines}
      adjustsFontSizeToFit={lines !== null || props.adjustsFontSizeToFit}
      allowFontScaling
      maxFontSizeMultiplier={theme.maxFontScale[variant]}
      style={[theme.typography[variant], { color: theme.colors[tone], flexShrink: 1 }, style]}
    >
      {lines ? lines.join('\n') : children}
    </Text>
  );
}
