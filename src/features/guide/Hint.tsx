import { useEffect, useState, type ReactNode } from 'react';
import { Animated, type StyleProp, type ViewStyle } from 'react-native';
import { useReduceMotion } from '@/components/Fade';
import { useTheme } from '@/theme';

// 触れるものだと、文字を使わずに示すふくらみ。on の間は、少し待ってから中身を 1 回ふくらませて戻し、間を置いて繰り返す。
// 「視差効果を減らす」では動かさない。
export function Hint({ on, style, children }: { on: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { motion, guide: { hint } } = useTheme();
  const still = useReduceMotion();
  const [scale] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (!on || still) return;
    const spring = (toValue: number) => Animated.spring(scale, { toValue, ...motion.tasteSpring, useNativeDriver: true });
    const swell = () => Animated.sequence([spring(hint.scale), spring(1)]).start();
    let timer = setTimeout(function repeat() {
      swell();
      timer = setTimeout(repeat, hint.every);
    }, hint.after);
    return () => {
      clearTimeout(timer);
      spring(1).start();
    };
  }, [on, still, scale, motion, hint]);
  return <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>;
}
