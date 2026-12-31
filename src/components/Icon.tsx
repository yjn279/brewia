import { useContext, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { useTheme, type IconName, type TextTone } from '../theme';
import { Glass, GlassContext, useGlass } from './Glass';

// scale は大きさの倍率。並べる文字と一緒に大きくするときに、その文字の倍率（useTextScale）を渡す。
type IconProps = { name: IconName; tone?: TextTone; size?: 'mark' | 'small' | 'edit' | 'regular' | 'tab' | 'large'; scale?: number };

// 意味の名前でアイコンを出す。記号は theme の対応から引く。読み上げは置かれた場所のラベルが担う。
export function Icon({ name, tone = 'textMuted', size = 'regular', scale = 1 }: IconProps) {
  const theme = useTheme();
  const sizes = { mark: theme.size.iconMark, small: theme.size.iconSmall, edit: theme.size.iconEdit, regular: theme.size.icon, tab: theme.size.iconTab, large: theme.size.iconLarge };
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

// アイコンだけのボタンの面。上端の行では丸い面で、ほかの場所では面を持たない。
export function IconFace({ disabled, children }: { disabled?: boolean; children: ReactNode }) {
  const { colors, shadows, size } = useTheme();
  const floating = useContext(GlassContext) !== null;
  return (
    <Glass height={size.touch} color={floating ? colors.surface : undefined} shadow={floating ? shadows.surface : undefined} disabled={disabled} style={{ alignItems: 'center', justifyContent: 'center' }}>
      {children}
    </Glass>
  );
}

type IconButtonProps = {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  // busy は処理中。見た目を変えずに、押しても受けない。
  busy?: boolean;
  // value は読み上げの値。
  value?: string;
  // inRow は、一覧の行の右端に置くとき。行の名前より目立たない色と大きさにする。
  inRow?: boolean;
};

// アイコンだけのボタン。押せる大きさを保ち、意味は読み上げのラベルで伝える。上端の行では、ガラスの丸い面に載せ、押したときの反応は iOS の標準に任せる。ほかの場所では面を持たない。
export function IconButton({ icon, label, onPress, disabled = false, busy = false, value, inRow = false }: IconButtonProps) {
  const theme = useTheme();
  const glass = useGlass();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLanguage="ja-JP"
      accessibilityLabel={label}
      accessibilityValue={value === undefined ? undefined : { text: value }}
      accessibilityState={{ busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => ({
        minWidth: theme.size.touch, minHeight: theme.size.touch,
        opacity: pressed && !glass ? theme.opacity.pressed : theme.opacity.resting,
      })}
    >
      <IconFace disabled={disabled}>
        <Icon name={icon} tone={disabled ? 'disabledText' : inRow ? 'textMuted' : 'text'} size={inRow ? 'edit' : 'regular'} />
      </IconFace>
    </Pressable>
  );
}

// 回る印。置いてすぐには出さず、待たせるほど長引いたときだけ出す。children は回る印が出るまで同じ場所に出しておくもの。
export function Spinner({ tone, children }: { tone: TextTone; children?: ReactNode }) {
  const { colors, motion, opacity } = useTheme();
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), motion.wait);
    return () => clearTimeout(timer);
  }, [motion]);
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center' }}>
      {children && <View style={{ opacity: late ? opacity.hidden : opacity.resting }}>{children}</View>}
      {late && <ActivityIndicator accessibilityLabel="読み込み中" accessibilityLanguage="ja-JP" color={colors[tone]} style={children ? { position: 'absolute' } : undefined} />}
    </View>
  );
}
