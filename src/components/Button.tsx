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

export function Button({ label, onPress, variant = 'primary', size = 'regular', disabled = false, accessibilityLabel = label, accessibilityHint, haptic, style }: ButtonProps) {
  const theme = useTheme();
  const appearances: Record<NonNullable<ButtonProps['variant']>, { backgroundColor: string; tone: TextTone }> = {
    primary: { backgroundColor: theme.colors.accent, tone: 'onAccent' },
    secondary: { backgroundColor: theme.colors.surfaceMuted, tone: 'text' },
    quiet: { backgroundColor: theme.colors.background, tone: 'accent' },
    destructive: { backgroundColor: theme.colors.danger, tone: 'onDanger' },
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
        borderRadius: size === 'large' ? theme.radius.lg : theme.radius.md,
        paddingHorizontal: theme.space.lg,
        paddingVertical: theme.space.md,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: disabled ? theme.colors.disabledSurface : appearance.backgroundColor,
        opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
      }, style]}
    >
      <AppText variant={size === 'large' ? 'heading' : 'label'} tone={disabled ? 'disabledText' : appearance.tone} style={{ textAlign: 'center' }}>{label}</AppText>
    </Pressable>
  );
}
