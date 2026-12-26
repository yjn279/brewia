import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, type HostInstance, type StyleProp, type ViewStyle } from 'react-native';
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

// 場所を動かしている Fold が、いまの高さが動き終えた高さよりどれだけ大きいかを返す関数を、置かれた Screen に伝える。返る関数で取り消す。
export const FoldContext = createContext<((excess: () => number) => () => void) | null>(null);

// 中身を、場所ごと 0.2 秒で出し入れする。children が空（null か false）になると、直前の中身が薄れて消えながら場所が詰まり、あとから加わると、場所が開きながら薄く現れる。下のものは、その分だけ一緒に動く。
// 部品が現れたときの中身は動かさずに出す。「視差効果を減らす」では動かさずに切り替える。ref は場所を取っている範囲で、中身が消えきると空になる。
export function Fold({ ref, style, children }: { ref?: Ref<HostInstance>; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { motion } = useTheme();
  const still = useReduceMotion();
  const wanted = children === false ? null : children;
  const present = wanted !== null;
  const [content, setContent] = useState(wanted);
  const next = wanted ?? (still ? null : content);
  if (next !== content) setContent(next);
  // resting は、開ききって動いていないこと。そのあいだの場所は、中身の高さに任せる。
  const [resting, setResting] = useState(present);
  if (resting && !present) setResting(false);
  // moving は、場所を動かしていること。重ねて置いた（absolute の）ものは、中身も含めて場所を取らない。
  const overlaid = StyleSheet.flatten(style)?.position === 'absolute';
  const moving = !overlaid && (present ? !resting : content !== null);
  const report = useContext(FoldContext);
  const inner = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    if (!moving) return;
    return report?.(() => {
      const [place = 0, body = 0] = [inner.current?.parentElement, inner.current].map((element) => element?.getBoundingClientRect().height);
      return place - (present ? body : 0);
    });
  }, [moving, present, report]);
  const [height, setHeight] = useState(0);
  const [shown] = useState(() => new Animated.Value(present ? 1 : 0));
  useEffect(() => {
    const animation = Animated.timing(shown, { toValue: present ? 1 : 0, duration: still ? 0 : motion.fade, useNativeDriver: false });
    animation.start(({ finished }) => {
      if (!finished) return;
      if (present) setResting(true);
      else setContent(null);
    });
    return () => animation.stop();
  }, [present, still, shown, motion]);
  if (content === null) return null;
  return (
    <Animated.View ref={ref} pointerEvents={present ? 'auto' : 'none'} accessibilityElementsHidden={!present}
      style={[style, { opacity: shown }, !resting && { height: shown.interpolate({ inputRange: [0, 1], outputRange: [0, height] }) }]}>
      {/* 場所が動いているあいだは、中身を流れから外す。流れの中では、場所の高さに合わせて中身まで縮むため。 */}
      <View ref={inner} onLayout={({ nativeEvent: { layout } }) => setHeight(layout.height)} style={!resting && { position: 'absolute', left: 0, right: 0 }}>
        <FoldContext value={moving || overlaid ? null : report}>{content}</FoldContext>
      </View>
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
