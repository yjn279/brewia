import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { useTheme, type IconName, type TextTone } from '../theme';

// scale は大きさの倍率。並べる文字と一緒に大きくするときに、その文字の倍率（useTextScale）を渡す。
type IconProps = { name: IconName; tone?: TextTone; size?: 'mark' | 'small' | 'clear' | 'regular' | 'tab' | 'large'; scale?: number };

// 意味の名前でアイコンを出す。記号は theme の対応から引く。読み上げは置かれた場所のラベルが担う。
export function Icon({ name, tone = 'textMuted', size = 'regular', scale = 1 }: IconProps) {
  const theme = useTheme();
  const sizes = { mark: theme.size.iconMark, small: theme.size.iconSmall, clear: theme.size.iconClear, regular: theme.size.icon, tab: theme.size.iconTab, large: theme.size.iconLarge };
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
  // busy は処理中。見た目を変えずに、押しても受けない。
  busy?: boolean;
};

// 画面の上端の、面のないアイコンだけのボタン。押せる大きさを保ち、意味は読み上げのラベルで伝える。
export function IconButton({ icon, label, onPress, tone = 'textMuted', disabled = false, busy = false }: IconButtonProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLanguage="ja-JP"
      accessibilityLabel={label}
      accessibilityState={{ busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => ({
        minWidth: theme.size.touch, minHeight: theme.size.touch, alignItems: 'center', justifyContent: 'center',
        opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
      })}
    >
      <Icon name={icon} tone={disabled ? 'disabledText' : tone} />
    </Pressable>
  );
}

// 空の画面。残りの高さの中央に、何の画面かを示す大きなアイコンだけを置く。
export function EmptyState({ icon }: { icon: IconName }) {
  return (
    <View style={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center' }}>
      <Icon name={icon} size="large" />
    </View>
  );
}

// 回る印。置いてすぐには出さず、待たせるほど長引いたときだけ出す。
export function Spinner({ tone }: { tone: TextTone }) {
  const { colors, motion } = useTheme();
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), motion.wait);
    return () => clearTimeout(timer);
  }, [motion]);
  return late && <ActivityIndicator accessibilityLabel="読み込み中" accessibilityLanguage="ja-JP" color={colors[tone]} />;
}

// 画面の読み込み中。
export function Loading() {
  return <View style={{ paddingVertical: useTheme().space.xl }}><Spinner tone="textMuted" /></View>;
}
