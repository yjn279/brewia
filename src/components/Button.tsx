import { useState, type ReactNode } from 'react';
import { Animated, Image, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme, type IconName, type TextTone } from '../theme';
import { AppText, useTextScale } from './AppText';
import { useReduceMotion } from './Fade';
import { Glass, useGlass } from './Glass';
import { Icon, Spinner } from './Icon';

type ButtonProps = {
  label: string;
  onPress: () => void;
  // tone は面の色。primary は主ボタンと選択、accentSurface は提案の反映、surface はほかの押せるもの、danger は面のない危険色の小さな文字、plain は面のない控えめな色の小さな文字、google は Google の印を付けた、Google の決まりの配色。
  tone?: 'primary' | 'accentSurface' | 'surface' | 'danger' | 'plain' | 'google';
  // small は人の名前など、主ボタンより小さいボタン。
  size?: 'large' | 'small';
  // disabled は、条件がそろわずに押せないとき。面をうすくする。
  disabled?: boolean;
  // busy は処理中。見た目を変えずに、押しても受けない。長引いたときだけ、主ボタンのアイコンの位置（なければ文字の左）に回る印を出す。
  busy?: boolean;
  // waiting は、回る印を出すか。別のボタンで始めた処理なら false にする。
  waiting?: boolean;
  icon?: IconName;
  // iconOnly は文字を出さずアイコンだけにする。label は読み上げに残る。アイコンは、large では上端の行のアイコンと同じ大きさのまま、small では並ぶ名前に合わせて大きくする。
  iconOnly?: boolean;
  // selected があると、選ぶボタン（飲んだ人）であることを読み上げに伝える。
  selected?: boolean;
  // maxScale は文字の拡大の上限を、ほかのボタンより低く止めるとき。幅の決まったボタンの長い語を、省かず 1 行に収める。
  maxScale?: number;
  // mark は文字の右に添える印。読み上げからは隠したもの。
  mark?: ReactNode;
  accessibilityLabel?: string;
  accessibilityValue?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// 両端の丸いボタン。大きい文字でも高さを変えないよう、文字は 1 行で収まる倍率で止める。
// 下の帯ではガラスになり、押したときの反応は iOS の標準に任せる。無地では、押しているあいだ縮み、離すとばねで戻る。面のない文字と、「視差効果を減らす」では、縮めずに薄くする。
export function Button({
  label, onPress, tone = 'primary', size = 'large', disabled = false, busy = false, waiting = busy, icon, iconOnly = false, selected, maxScale, mark,
  accessibilityLabel = label, accessibilityValue, accessibilityHint, style,
}: ButtonProps) {
  const theme = useTheme();
  const quiet = tone === 'danger' || tone === 'plain';
  const textTone: TextTone = disabled ? 'disabledText' : ({ primary: 'onPrimary', accentSurface: 'accent', surface: 'text', danger: 'danger', plain: 'textMuted', google: 'onGoogle' } as const)[tone];
  const variant = quiet ? 'overline' : tone === 'google' ? 'google' : 'button';
  const textScale = useTextScale(variant);
  const still = useReduceMotion();
  const glass = useGlass();
  const sinks = !glass && !quiet && !still;
  const [pressed, setPressed] = useState(false);
  const [scale] = useState(() => new Animated.Value(1));
  const { colors, motion } = theme;
  const height = size === 'large' ? theme.size.button : theme.size.touch;
  const color = quiet ? undefined : disabled ? colors.disabledSurface : colors[tone];
  // 無地の面のふちと影。下に落ちる影で浮かぶのは主ボタンだけ。
  const shadow = quiet || disabled || tone === 'google' ? undefined : theme.shadows[tone === 'primary' ? 'primary' : 'surface'];
  const symbol = tone === 'google' ? <GoogleMark scale={textScale} /> : icon && <Icon name={icon} tone={textTone} size={iconOnly ? 'regular' : 'mark'} scale={iconOnly && size === 'large' ? 1 : textScale} />;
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
        minHeight: height, minWidth: theme.size.touch,
        opacity: pressed && !glass && !sinks ? theme.opacity.pressed : theme.opacity.resting,
        transform: [{ scale }],
      }, style]}
    >
      <Glass height={height} color={color} shadow={shadow} floats={tone === 'primary' && !disabled} disabled={disabled} style={{
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: tone === 'google' ? theme.space.md : size === 'large' ? theme.space.sm : theme.space.xs,
        paddingHorizontal: iconOnly ? theme.space.none : theme.space.lg,
      }}>
        {symbol && spins ? <Spinner tone={textTone}>{symbol}</Spinner> : symbol}
        {!iconOnly && (
          <View style={{ flexShrink: 1 }}>
            {spins && !symbol && (
              <View style={{ position: 'absolute', top: 0, bottom: 0, right: '100%', marginRight: theme.space.sm, justifyContent: 'center' }}><Spinner tone={textTone} /></View>
            )}
            <AppText variant={variant} tone={textTone} numberOfLines={1} maxScale={maxScale}>{label}</AppText>
          </View>
        )}
        {mark}
      </Glass>
    </AnimatedPressable>
  );
}

// Google の印。色と形は変えない。
export function GoogleMark({ scale }: { scale: number }) {
  const side = useTheme().size.googleMark * scale;
  return <Image source={require('../../assets/google.png')} accessibilityElementsHidden style={{ width: side, height: side }} />;
}
