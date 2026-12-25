import { useState, type ReactNode } from 'react';
import { Animated, Image, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { useTheme, type IconName, type TextTone } from '../theme';
import { AppText, useTextScale } from './AppText';
import { useReduceMotion } from './Fade';
import { Icon, Spinner } from './Icon';

type ButtonProps = {
  label: string;
  onPress: () => void;
  // tone は面の色。primary は主ボタンと選択、accent はいま注いでいる最中、accentSurface は提案の反映、surface はほかの押せるもの、danger は面のない危険色の小さな文字、apple と google は、ログインの相手の印を付けた、相手の決まりの配色。
  tone?: 'primary' | 'accent' | 'accentSurface' | 'surface' | 'danger' | 'apple' | 'google';
  // small は人の名前など、主ボタンより小さいボタン。
  size?: 'large' | 'small';
  // disabled は、条件がそろわずに押せないとき。面をうすくする。
  disabled?: boolean;
  // busy は処理中。見た目を変えずに、押しても受けない。長引いたときだけ、主ボタンのアイコンの位置（なければ文字の左）に回る印を出す。
  busy?: boolean;
  // waiting は、その処理をこのボタンで始めたこと。並んだボタンのどれかを押したとき、ほかのボタンには回る印を出さない。
  waiting?: boolean;
  icon?: IconName;
  // iconOnly は文字を出さずアイコンだけにする。label は読み上げに残る。
  iconOnly?: boolean;
  // selected があると、選ぶボタン（飲んだ人）であることを読み上げに伝える。
  selected?: boolean;
  // mark は文字の右に添える印。読み上げからは隠したもの。
  mark?: ReactNode;
  accessibilityLabel?: string;
  accessibilityValue?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// 両端の丸いボタン。大きい文字でも高さを変えないよう、文字は 1 行で収まる倍率で止める。
// 押しているあいだ縮み、離すとばねで戻る。面のない危険色の文字と、「視差効果を減らす」では、縮めずに薄くする。
export function Button({
  label, onPress, tone = 'primary', size = 'large', disabled = false, busy = false, waiting = busy, icon, iconOnly = false, selected, mark,
  accessibilityLabel = label, accessibilityValue, accessibilityHint, style,
}: ButtonProps) {
  const theme = useTheme();
  const quiet = tone === 'danger';
  const textTone: TextTone = disabled ? 'disabledText' : ({ primary: 'onPrimary', accent: 'onAccent', accentSurface: 'accent', surface: 'text', danger: 'danger', apple: 'onApple', google: 'onGoogle' } as const)[tone];
  const variant = quiet ? 'overline' : 'button';
  const textScale = useTextScale(variant);
  const still = useReduceMotion();
  const sinks = !quiet && !still;
  const [pressed, setPressed] = useState(false);
  const [scale] = useState(() => new Animated.Value(1));
  const { motion } = theme;
  const provider = tone === 'apple' || tone === 'google' ? tone : null;
  const symbol = provider ? <ProviderMark provider={provider} scale={textScale} /> : icon && <Icon name={icon} tone={textTone} size={iconOnly ? 'regular' : 'mark'} scale={textScale} />;
  const spins = waiting && size === 'large';
  const press = (down: boolean) => {
    setPressed(down);
    if (!sinks) return;
    (down ? Animated.timing(scale, { toValue: motion.press.scale, duration: motion.press.duration, useNativeDriver: true })
      : Animated.spring(scale, { toValue: 1, ...motion.spring, useNativeDriver: true })).start();
  };
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLanguage="ja-JP"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={accessibilityValue === undefined ? undefined : { text: accessibilityValue }}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ busy, selected }}
      disabled={disabled || busy}
      onPress={onPress}
      onPressIn={() => press(true)}
      onPressOut={() => press(false)}
      style={[{
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: provider ? theme.space.md : size === 'large' ? theme.space.sm : theme.space.xs,
        minHeight: size === 'large' ? theme.size.button : theme.size.touch, minWidth: theme.size.touch,
        paddingHorizontal: iconOnly ? theme.space.none : theme.space.lg,
        borderRadius: theme.radius.full, borderWidth: tone === 'apple' ? theme.borderWidth.provider : undefined, borderColor: theme.colors.appleLine,
        backgroundColor: quiet ? 'transparent' : disabled ? theme.colors.disabledSurface : theme.colors[tone],
        opacity: pressed && !sinks ? theme.opacity.pressed : theme.opacity.resting,
        transform: [{ scale }],
      }, style]}
    >
      {symbol && spins ? <Spinner tone={textTone}>{symbol}</Spinner> : symbol}
      {!iconOnly && (
        <View style={{ flexShrink: 1 }}>
          {spins && !symbol && (
            <View style={{ position: 'absolute', top: 0, bottom: 0, right: '100%', marginRight: theme.space.sm, justifyContent: 'center' }}><Spinner tone={textTone} /></View>
          )}
          <AppText variant={variant} tone={textTone} numberOfLines={1}>{label}</AppText>
        </View>
      )}
      {mark}
    </AnimatedPressable>
  );
}

// ログインの相手の印。色と形は変えない。Apple の印は、SF Symbols が「Apple でサインイン」を指すときだけに使わせているもの。
function ProviderMark({ provider, scale }: { provider: 'apple' | 'google'; scale: number }) {
  const { colors, size } = useTheme();
  const side = size.providerMark * scale;
  if (provider === 'apple') return <SymbolView name="apple.logo" tintColor={colors.onApple} size={side} accessibilityElementsHidden />;
  return <Image source={require('../../assets/google.png')} accessibilityElementsHidden style={{ width: side, height: side }} />;
}
