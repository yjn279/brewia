import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme';

// 「視差効果を減らす」の設定。
export function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => { if (active) setReduce(enabled); })
      .catch((cause: unknown) => console.error('視差効果を減らす設定を読めませんでした。', cause));
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return reduce;
}

// 中身を、短い不透明度の動きで出し入れする。children が空（null か false）になると、直前の中身が場所を残したまま薄れて消える。
// 消えた中身は押せず、読み上げにも出ない。部品が現れたときの中身は動かさずに出し、appears なら薄く現れる。「視差効果を減らす」では動かさずに切り替える。
export function Fade({ appears = false, style, children }: { appears?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const theme = useTheme();
  const still = useReduceMotion();
  const shown = children !== null && children !== false;
  const [content, setContent] = useState(children);
  if (shown && content !== children) setContent(children);
  const [opacity] = useState(() => new Animated.Value(shown && !appears ? theme.opacity.resting : theme.opacity.hidden));
  useEffect(() => {
    const target = shown ? theme.opacity.resting : theme.opacity.hidden;
    if (still) { opacity.setValue(target); return; }
    const animation = Animated.timing(opacity, { toValue: target, duration: theme.motion.fade, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [shown, still, opacity, theme]);
  return (
    <Animated.View style={[style, { opacity }]} pointerEvents={shown ? 'auto' : 'none'}
      accessibilityElementsHidden={!shown} importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}>
      {content}
    </Animated.View>
  );
}

// 現れたときに、薄く小さい形から元の形になる。moves が false なら動かさない。「視差効果を減らす」では動かさずに出す。
export function Appear({ moves = true, style, children }: { moves?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { motion, opacity } = useTheme();
  const still = useReduceMotion();
  const [shown] = useState(() => new Animated.Value(moves ? 0 : 1));
  useEffect(() => {
    if (still) { shown.setValue(1); return; }
    const animation = Animated.timing(shown, { toValue: 1, duration: motion.fade, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [shown, still, motion]);
  return (
    <Animated.View style={[style, {
      opacity: shown.interpolate({ inputRange: [0, 1], outputRange: [opacity.hidden, opacity.resting] }),
      transform: [{ scale: shown.interpolate({ inputRange: [0, 1], outputRange: [motion.appearFrom, 1] }) }],
    }]}>
      {children}
    </Animated.View>
  );
}

// running のあいだ、period ミリ秒かけて 0 から 1 へ進むことを繰り返す値。止まっている間と、「視差効果を減らす」では null。
export function useLoop(period: number, running: boolean): Animated.Value | null {
  const still = useReduceMotion();
  const moving = running && !still;
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!moving) return;
    const animation = Animated.loop(Animated.timing(value, { toValue: 1, duration: period, easing: Easing.linear, useNativeDriver: true }));
    animation.start();
    return () => {
      animation.stop();
      value.setValue(0);
    };
  }, [value, period, moving]);
  return moving ? value : null;
}
