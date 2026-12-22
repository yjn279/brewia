import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, type StyleProp, type ViewStyle } from 'react-native';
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

// 場所を残したまま、中身を短い不透明度の動きで出し入れする。消えている間は押せず、読み上げにも出ない。
// initial は出始めの見え方。shown と違えば、出始めから shown へ動く。「視差効果を減らす」では動かさずに切り替える。
export function Fade({ shown, initial = shown, style, children }: { shown: boolean; initial?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const theme = useTheme();
  const still = useReduceMotion();
  const [opacity] = useState(() => new Animated.Value(initial ? theme.opacity.resting : theme.opacity.hidden));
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
      {children}
    </Animated.View>
  );
}
