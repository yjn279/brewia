import { Text, useWindowDimensions, type TextProps } from 'react-native';
import { useTheme, type TextTone, type TypographyName } from '../theme';

type AppTextProps = Omit<TextProps, 'allowFontScaling' | 'maxFontSizeMultiplier'> & {
  variant?: TypographyName;
  tone?: TextTone;
  // oneLine は名前のように長さの決まらない文。標準の大きさでは 1 行に収め、大きな文字では切らずに折り返す。
  oneLine?: boolean;
};

// 文字の種類ごとの、端末の設定に対する実際の拡大の倍率（上限 maxFontScale で止めたもの）。文字に添える印の大きさをそろえるときに使う。
export function useTextScale(variant: TypographyName): number {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const max = theme.maxFontScale[variant];
  return max === 0 ? fontScale : Math.min(fontScale, max);
}

// 拡大の上限は文字の種類ごとに規則で決める。日本語は文節で折り返す。
export function AppText({ variant = 'body', tone = 'text', oneLine = false, style, ...props }: AppTextProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const lines = oneLine && fontScale < theme.layout.stackFontScale ? 1 : props.numberOfLines;
  return (
    <Text
      accessibilityRole="text"
      accessibilityLanguage="ja-JP"
      lineBreakStrategyIOS="standard"
      {...props}
      numberOfLines={lines}
      allowFontScaling
      maxFontSizeMultiplier={theme.maxFontScale[variant]}
      style={[theme.typography[variant], { color: theme.colors[tone], flexShrink: 1 }, style]}
    />
  );
}
