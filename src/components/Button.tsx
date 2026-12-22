import { ActivityIndicator, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme, type IconName, type TextTone } from '../theme';
import { AppText, useTextScale } from './AppText';
import { Icon } from './Icon';

export type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'quiet' | 'destructive';
  // pour は計測中の投目のボタン。背が高く、アイコンと文字を大きくする。
  size?: 'regular' | 'large' | 'pour';
  disabled?: boolean;
  // busy は処理中。押せない見た目にし、文字の横に回る印を出す。
  busy?: boolean;
  icon?: IconName;
  // iconOnly は文字を出さずアイコンだけにする。label は読み上げに残る。
  iconOnly?: boolean;
  // selected があると、選ぶボタン（飲んだ人など）になる。選択中は強調色の輪郭、選ばれていなければ輪郭なしの控えめな文字。
  selected?: boolean;
  // faded は期限の切れたものなど、効いていないことを示す薄い見た目。押せることは変わらない。
  faded?: boolean;
  accessibilityLabel?: string;
  accessibilityValue?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

// 塗りは primary だけ。secondary は細い輪郭と本文の色、quiet は強調色の文字だけ、destructive は危険色の文字だけ。
export function Button({
  label, onPress, variant = 'primary', size = 'regular', disabled: disabledProp = false, busy = false, icon, iconOnly = false, selected, faded = false,
  accessibilityLabel = label, accessibilityValue, accessibilityHint, style,
}: ButtonProps) {
  const theme = useTheme();
  const disabled = disabledProp || busy;
  const appearances: Record<NonNullable<ButtonProps['variant']>, { backgroundColor: string; borderColor: string; tone: TextTone }> = {
    primary: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary, tone: 'onPrimary' },
    secondary: { backgroundColor: 'transparent', borderColor: theme.colors.border, tone: 'text' },
    quiet: { backgroundColor: 'transparent', borderColor: 'transparent', tone: 'accent' },
    destructive: { backgroundColor: 'transparent', borderColor: 'transparent', tone: 'danger' },
  };
  const choice = selected !== undefined;
  const appearance = choice
    ? { backgroundColor: 'transparent', borderColor: selected ? theme.colors.accent : 'transparent', tone: selected ? 'text' : 'textMuted' } as const
    : appearances[variant];
  const outlined = choice || variant === 'primary' || variant === 'secondary';
  const pour = size === 'pour';
  const textVariant = pour ? 'title' : outlined ? 'label' : 'body';
  // アイコンは文字と同じ倍率で大きくする。
  const scale = useTextScale(textVariant);
  const heights = { regular: outlined ? theme.size.control : theme.size.touch, large: theme.size.largeControl, pour: theme.size.pourControl };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLanguage="ja-JP"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={accessibilityValue === undefined ? undefined : { text: accessibilityValue }}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, busy, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [{
        minHeight: heights[size],
        borderRadius: theme.radius.full,
        borderWidth: theme.borderWidth.regular,
        paddingHorizontal: iconOnly ? theme.space.lg : outlined ? theme.space.xl : theme.space.sm,
        paddingVertical: theme.space.sm,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: disabled && variant === 'primary' ? theme.colors.disabledSurface : appearance.backgroundColor,
        borderColor: disabled && outlined && appearance.borderColor !== 'transparent' ? theme.colors.disabledSurface : appearance.borderColor,
        opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
      }, style]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.sm, opacity: faded ? theme.opacity.faded : theme.opacity.resting }}>
        {busy && <ActivityIndicator color={theme.colors.disabledText} />}
        {icon && !busy && <Icon name={icon} tone={disabled ? 'disabledText' : appearance.tone} size={pour || iconOnly ? 'regular' : 'small'} scale={scale} />}
        {!iconOnly && <AppText variant={textVariant} tone={disabled ? 'disabledText' : appearance.tone} style={{ textAlign: 'center' }}>{label}</AppText>}
      </View>
    </Pressable>
  );
}
