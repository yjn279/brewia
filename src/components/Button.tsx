import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme, type TextTone } from '../theme';
import { AppText } from './AppText';

export type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'quiet' | 'destructive';
  size?: 'regular' | 'large';
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

// 塗りは primary だけ。secondary は細い輪郭と本文の色、quiet は強調色の文字だけ、destructive は危険色の文字だけ。
export function Button({ label, onPress, variant = 'primary', size = 'regular', disabled = false, accessibilityLabel = label, accessibilityHint, style }: ButtonProps) {
  const theme = useTheme();
  const appearances: Record<NonNullable<ButtonProps['variant']>, { backgroundColor: string; borderColor: string; tone: TextTone }> = {
    primary: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary, tone: 'onPrimary' },
    secondary: { backgroundColor: 'transparent', borderColor: theme.colors.border, tone: 'text' },
    quiet: { backgroundColor: 'transparent', borderColor: 'transparent', tone: 'accent' },
    destructive: { backgroundColor: 'transparent', borderColor: 'transparent', tone: 'danger' },
  };
  const appearance = appearances[variant];
  const outlined = variant === 'primary' || variant === 'secondary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLanguage="ja-JP"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [{
        minHeight: size === 'large' ? theme.size.largeControl : outlined ? theme.size.control : theme.size.touch,
        borderRadius: theme.radius.full,
        borderWidth: theme.borderWidth.regular,
        paddingHorizontal: outlined ? theme.space.xl : theme.space.sm,
        paddingVertical: theme.space.sm,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: disabled && variant === 'primary' ? theme.colors.disabledSurface : appearance.backgroundColor,
        borderColor: disabled && outlined ? theme.colors.disabledSurface : appearance.borderColor,
        opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
      }, style]}
    >
      <AppText variant={outlined ? 'label' : 'body'} tone={disabled ? 'disabledText' : appearance.tone} style={{ textAlign: 'center' }}>{label}</AppText>
    </Pressable>
  );
}
