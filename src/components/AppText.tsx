import { Text, type TextProps } from 'react-native';
import { useTheme, type TextTone, type TypographyName } from '../theme';

export type AppTextProps = Omit<TextProps, 'allowFontScaling' | 'maxFontSizeMultiplier' | 'numberOfLines' | 'adjustsFontSizeToFit'> & {
  variant?: TypographyName;
  tone?: TextTone;
};

export function AppText({ variant = 'body', tone = 'text', style, ...props }: AppTextProps) {
  const theme = useTheme();
  return (
    <Text
      accessibilityRole="text"
      accessibilityLanguage="ja-JP"
      {...props}
      allowFontScaling
      maxFontSizeMultiplier={0}
      style={[theme.typography[variant], { color: theme.colors[tone], flexShrink: 1 }, style]}
    />
  );
}
