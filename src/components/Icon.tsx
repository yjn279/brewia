import { ActivityIndicator, Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { useTheme, type IconName, type TextTone } from '../theme';

// scale は大きさの倍率。並べる文字と一緒に大きくするときに、その文字の倍率（useTextScale）を渡す。
type IconProps = { name: IconName; tone?: TextTone; size?: 'small' | 'field' | 'regular' | 'large'; scale?: number };

// 意味の名前でアイコンを出す。記号は theme の対応から引く。読み上げは置かれた場所のラベルが担う。
export function Icon({ name, tone = 'textMuted', size = 'regular', scale = 1 }: IconProps) {
  const theme = useTheme();
  const sizes = { small: theme.size.iconSmall, field: theme.size.iconField, regular: theme.size.icon, large: theme.size.iconLarge };
  return <SymbolView name={theme.icons[name]} tintColor={theme.colors[tone]} size={sizes[size] * scale} weight="medium" accessibilityElementsHidden importantForAccessibility="no" />;
}

type IconButtonProps = {
  icon: IconName;
  label: string;
  onPress: () => void;
  tone?: TextTone;
  disabled?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

// アイコンだけのボタン。押せる大きさを保ち、意味は読み上げのラベルで伝える。
export function IconButton({ icon, label, onPress, tone = 'accent', disabled = false, accessibilityHint, style }: IconButtonProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLanguage="ja-JP"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [{
        minWidth: theme.size.touch, minHeight: theme.size.touch, alignItems: 'center', justifyContent: 'center',
        opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
      }, style]}
    >
      <Icon name={icon} tone={disabled ? 'disabledText' : tone} />
    </Pressable>
  );
}

// 読み込み中の回る印。
export function Loading() {
  const theme = useTheme();
  return <ActivityIndicator accessibilityLabel="読み込み中" accessibilityLanguage="ja-JP" color={theme.colors.textMuted} style={{ paddingVertical: theme.space.xl }} />;
}
