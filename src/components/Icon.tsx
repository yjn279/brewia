import { ActivityIndicator, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { useTheme, type IconName, type TextTone } from '../theme';

// scale は大きさの倍率。並べる文字と一緒に大きくするときに、その文字の倍率（useTextScale）を渡す。
type IconProps = { name: IconName; tone?: TextTone; size?: 'small' | 'field' | 'clear' | 'regular' | 'large'; scale?: number };

// 意味の名前でアイコンを出す。記号は theme の対応から引く。読み上げは置かれた場所のラベルが担う。
export function Icon({ name, tone = 'textMuted', size = 'regular', scale = 1 }: IconProps) {
  const theme = useTheme();
  const sizes = { small: theme.size.iconSmall, field: theme.size.iconField, clear: theme.size.iconClear, regular: theme.size.icon, large: theme.size.iconLarge };
  const symbol = theme.icons[name];
  if (symbol === 'coffeeBean') return <CoffeeBean color={theme.colors[tone]} size={sizes[size] * scale} />;
  return <SymbolView name={symbol} tintColor={theme.colors[tone]} size={sizes[size] * scale} weight="medium" accessibilityElementsHidden importantForAccessibility="no" />;
}

// コーヒー豆。一辺 size の正方形に、傾けた楕円の輪郭と、中央の S 字の溝を線で描く。
// 溝は正弦の 1 周期の線で、線の太さの丸を重ねて並べる（端は丸くなる）。
function CoffeeBean({ color, size }: { color: string; size: number }) {
  const shape = useTheme().coffeeBean;
  const line = size * shape.stroke;
  const length = size * shape.crease;
  const steps = Array.from({ length: shape.beads + 1 }, (_, index) => index / shape.beads);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, transform: [{ rotate: `${shape.tilt}deg` }] }}
    >
      <View style={{
        position: 'absolute', width: size * shape.width, height: size * shape.height, borderRadius: '50%', borderWidth: line, borderColor: color,
        left: (size - size * shape.width) / 2, top: (size - size * shape.height) / 2,
      }} />
      {steps.map((step) => (
        <View key={step} style={{
          position: 'absolute', width: line, height: line, borderRadius: line / 2, backgroundColor: color,
          left: (size - line) / 2 + size * shape.bulge * Math.sin(2 * Math.PI * step), top: (size - length - line) / 2 + length * step,
        }} />
      ))}
    </View>
  );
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
