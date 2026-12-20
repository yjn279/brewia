import * as Haptics from 'expo-haptics';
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
  haptic?: 'selection' | 'impact';
  style?: StyleProp<ViewStyle>;
};

// primary は塗り、secondary は強調色の輪郭、quiet は文字だけ、destructive は危険色の輪郭。
export function Button({ label, onPress, variant = 'primary', size = 'regular', disabled = false, accessibilityLabel = label, accessibilityHint, haptic, style }: ButtonProps) {
  const theme = useTheme();
  const appearances: Record<NonNullable<ButtonProps['variant']>, { backgroundColor: string; borderColor: string; tone: TextTone }> = {
    primary: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary, tone: 'onPrimary' },
    secondary: { backgroundColor: theme.colors.surface, borderColor: theme.colors.accent, tone: 'accent' },
    quiet: { backgroundColor: 'transparent', borderColor: 'transparent', tone: 'accent' },
    destructive: { backgroundColor: 'transparent', borderColor: theme.colors.danger, tone: 'danger' },
  };
  const appearance = appearances[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLanguage="ja-JP"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        if (haptic === 'selection') void Haptics.selectionAsync();
        if (haptic === 'impact') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onPress();
      }}
      style={({ pressed }) => [{
        minHeight: size === 'large' ? theme.size.largeControl : theme.size.control,
        borderRadius: theme.radius.full,
        borderWidth: theme.borderWidth.regular,
        paddingHorizontal: theme.space.lg,
        paddingVertical: theme.space.md,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: disabled && variant === 'primary' ? theme.colors.disabledSurface : appearance.backgroundColor,
        borderColor: disabled && variant !== 'quiet' ? theme.colors.disabledSurface : appearance.borderColor,
        opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
      }, style]}
    >
      <AppText variant={size === 'large' ? 'button' : 'label'} tone={disabled ? 'disabledText' : appearance.tone} style={{ textAlign: 'center' }}>{label}</AppText>
    </Pressable>
  );
}
