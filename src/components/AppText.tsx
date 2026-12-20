import { Text, type TextProps } from 'react-native';
import { useTheme, type TextTone, type TypographyName } from '../theme';

export type AppTextProps = Omit<TextProps, 'allowFontScaling' | 'maxFontSizeMultiplier'> & {
  variant?: TypographyName;
  tone?: TextTone;
};

// 拡大の上限は文字の種類ごとに規則で決める。日本語は文節で折り返す。
export function AppText({ variant = 'body', tone = 'text', style, ...props }: AppTextProps) {
  const theme = useTheme();
  return (
    <Text
      accessibilityRole="text"
      accessibilityLanguage="ja-JP"
      lineBreakStrategyIOS="standard"
      {...props}
      allowFontScaling
      maxFontSizeMultiplier={theme.maxFontScale[variant]}
      style={[theme.typography[variant], { color: theme.colors[tone], flexShrink: 1 }, style]}
    />
  );
}
