import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useTheme } from '../theme';
import { concealed, useKept, useProgress, useReduceMotion } from './Fade';

// 「透明度を下げる」の設定。端末から読むまでは null。
let reduced: boolean | null = null;
let watching = false;
const listeners = new Set<() => void>();

function settle(next: boolean) {
  reduced = next;
  for (const listener of listeners) listener();
}

// 設定が変わるたびに listener を呼ぶ。返す関数で取り消す。設定を見るのは全体で 1 か所だけで、最初に呼ばれたときに始める。
export function watchGlass(listener: () => void): () => void {
  listeners.add(listener);
  if (!watching) {
    watching = true;
    AccessibilityInfo.addEventListener('reduceTransparencyChanged', settle);
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((enabled) => { if (reduced === null) settle(enabled); })
      .catch((cause: unknown) => console.error('透明度を下げる設定を読めませんでした。', cause));
  }
  return () => { listeners.delete(listener); };
}

// 後ろを透かしてよいか。「透明度を下げる」の設定と、設定を読むまでの間は、透かさない。
export const isClear = () => reduced === false;
export const useClear = () => useSyncExternalStore(watchGlass, isClear);

// 浮かぶ操作をガラスで描くか。後ろを透かせないときと、iOS 26 より前は、無地で描く。
export const isGlassOn = () => isClear() && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

// 本文の上に浮かぶ操作（上端の行と下の帯のボタン）の場所か。値は、その操作が出ているか。ほかの場所では null。
export const GlassContext = createContext<boolean | null>(null);

// 置かれた場所のボタンを、ガラスで描くか。
export function useGlass() {
  const on = useSyncExternalStore(watchGlass, isGlassOn);
  return useContext(GlassContext) !== null && on;
}

// 浮かぶ操作の出し入れ。children が空（null か false）になると、直前の中身が場所を残したまま消える。消えた操作は押せず、読み上げにも出ない。
// through は、出ているあいだ、中の操作のない所を押した指を後ろに渡すこと。
// ガラスは、自身か親を薄くすると描かれなくなるので、ここでは薄くせず、中の Glass がガラスと中身を別々に消す。
export function GlassFade({ style, through = false, children }: { style?: StyleProp<ViewStyle>; through?: boolean; children: ReactNode }) {
  const [shown, content] = useKept(children);
  // 中身を置いた次の描画で出し始め、現れるときも動きを付ける。
  const [lit, setLit] = useState(shown);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setLit(shown));
    return () => cancelAnimationFrame(frame);
  }, [shown]);
  // collapsable を切るのは、出し入れでネイティブの View が作り直されて、ガラスの動きが途切れないようにするため。
  return <View collapsable={false} style={style} {...concealed(!shown)} {...(shown && through && { pointerEvents: 'box-none' })}><GlassContext value={lit}>{content}</GlassContext></View>;
}

// 両端の丸いボタンの面。浮かぶ操作ではガラスに、ガラスを使えないときと本文の中では無地にする。形と大きさは変わらない。
// height は面の高さ、color は無地の色（なければ面を出さない）で、ガラスにも同じ色を付ける（面の色の代わりには glass）。style は中身の並べ方。
// shadow は無地の面のふちと影。ガラスのふちはシステムが描くので、ガラスに足すのは floats の下に落ちる影だけにする。
// 影は、ガラスの後ろの別の View が持つ。GlassView は薄くできないが、この View はガラスの親ではないので、中身と一緒に薄くできる。
export function Glass({ height, color, shadow, floats = false, disabled = false, style, children }: {
  height: number; color?: string; shadow?: string; floats?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode;
}) {
  const { colors, motion, radius, scheme, shadows } = useTheme();
  const glass = useGlass();
  const still = useReduceMotion();
  const shown = useContext(GlassContext) ?? true;
  const opacity = useProgress(shown);
  if (!glass) return <Animated.View style={[{ flexGrow: 1, borderRadius: radius.full, backgroundColor: color, boxShadow: shadow, opacity }, style]}>{children}</Animated.View>;
  return (
    <>
      {floats && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: height / 2, boxShadow: shadows.float, opacity }]} />}
      <GlassView glassEffectStyle={{ style: shown ? 'regular' : 'none', animate: !still, animationDuration: motion.fade / 1000 }} tintColor={color === colors.surface ? colors.glass : color}
        colorScheme={scheme} isInteractive={!disabled} style={{ flexGrow: 1, borderRadius: height / 2 }}>
        <Animated.View style={[{ flexGrow: 1, opacity }, style]}>{children}</Animated.View>
      </GlassView>
    </>
  );
}
