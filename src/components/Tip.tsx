import { useEffect, useState, type Ref } from 'react';
import { Animated, Pressable, View, type HostInstance } from 'react-native';
import { useTheme } from '../theme';
import { AppText, useTextScale } from './AppText';
import { useReduceMotion } from './Fade';
import { Icon } from './Icon';
import { finishTip, useTip, type TipId } from './tips';

const texts: Record<TipId, string> = {
  number: 'タップして豆やお湯の量を決めます',
  pourEnd: 'お湯を注ぎ終えたらタップします',
  pourStart: '次のお湯を注ぎ始めたらタップします',
  taste: '飲んだ味に近い所へ丸を動かします',
  apply: '矢印の数字に変えます',
};

type TipProps = {
  // id は、いまの画面で次の操作を示す吹き出し。なければ null。もうできた操作なら出ない。
  id: TipId | null;
  // last は、文の前に添える前回の味わい（「酸っぱかった」）。添えると、文を 2 行に分ける。
  last?: string;
  // points は矢印の向き。up は指すもののすぐ下に、down はすぐ上に置く。
  points: 'up' | 'down';
  // spill は、指すものの右端を越えて広がれる幅。
  spill?: number;
  // ref は場所を取っている範囲で、上端か下端が指すものに接している。出ていない間は空。
  ref?: Ref<HostInstance>;
};

// 矢印の付いた吹き出し。指すものと同じ幅の枠の中で、指すものの隣に置く。何にも重ならず、下のものを押し下げる（down では、上のものを押し上げる）。
// 閉じるか、指した操作をすると、薄れて消えながら場所が詰まる。「視差効果を減らす」では動かさない。
export function Tip({ id, last, points, spill = 0, ref }: TipProps) {
  const { motion } = useTheme();
  const still = useReduceMotion();
  const wanted = useTip(id) ? id : null;
  // content はいま描いている吹き出し。出すものがなくなっても、薄れて消えるまでは直前のものを描く。
  const [content, setContent] = useState(wanted);
  const next = wanted ?? (still ? null : content);
  if (next !== content) setContent(next);
  const leaving = wanted === null && content !== null;
  const [height, setHeight] = useState(0);
  const [shown] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (!leaving) return;
    const animation = Animated.timing(shown, { toValue: 0, duration: motion.fade, useNativeDriver: false });
    animation.start(({ finished }) => { if (finished) setContent(null); });
    return () => {
      animation.stop();
      shown.setValue(1);
    };
  }, [leaving, shown, motion]);
  if (content === null) return null;
  return (
    <Animated.View ref={ref} pointerEvents={leaving ? 'none' : 'auto'} accessibilityElementsHidden={leaving}
      style={[
        { justifyContent: points === 'up' ? 'flex-start' : 'flex-end' },
        leaving && { opacity: shown, height: shown.interpolate({ inputRange: [0, 1], outputRange: [0, height] }) },
      ]}>
      {/* 場所が詰まるあいだも、吹き出しの形は変えない。 */}
      <View onLayout={({ nativeEvent: { layout } }) => setHeight(layout.height)} style={leaving && { height }}>
        <Bubble key={content} id={content} last={last} points={points} spill={spill} />
      </View>
    </Animated.View>
  );
}

// 吹き出しの形。矢印の先は枠の中央（指すものの中央）を指し、本体は、up では中央に、down では左端から置く。矢印の先を中心にして現れ、どこを押しても閉じる。
function Bubble({ id, last, points, spill }: { id: TipId; last?: string; points: 'up' | 'down'; spill: number }) {
  const { colors, motion, opacity, radius, space, tip } = useTheme();
  const still = useReduceMotion();
  const textScale = useTextScale('button');
  const [pressed, setPressed] = useState(false);
  const [shown] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) { shown.setValue(1); return; }
    const animation = Animated.timing(shown, { toValue: 1, duration: motion.fade, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [shown, still, motion]);
  const lines = last === undefined ? [texts[id]] : [`前回は${last}ので、`, texts[id]];
  const { width, height, radius: round } = tip.arrow;
  const [near, nearMargin, nearPadding, nearCorner] = points === 'up' ? (['top', 'marginTop', 'paddingTop', 'borderTopLeftRadius'] as const)
    : (['bottom', 'marginBottom', 'paddingBottom', 'borderBottomRightRadius'] as const);
  // 矢印は、先になる角だけを丸めた正方形を 45 度回した形の半分で、残りの半分は本体に隠れる。half は対角線の半分で、先の丸みで縮む分だけ高さより長い。
  const half = height + round * (Math.SQRT2 - 1);
  const side = half * Math.SQRT2;
  return (
    <Animated.View style={{ [nearMargin]: tip.gap, transformOrigin: near, opacity: shown, transform: [{ scale: shown.interpolate({ inputRange: [0, 1], outputRange: [tip.from, 1] }) }] }}>
      <View style={{ [nearPadding]: height, opacity: pressed ? opacity.pressed : opacity.resting }}>
        <View style={{ position: 'absolute', left: 0, right: 0, [near]: height - side / 2, alignItems: 'center' }}>
          <View style={{ width: side, height: side, [nearCorner]: round, backgroundColor: colors.tip, transform: [{ scaleX: width / (2 * half) }, { rotate: '45deg' }] }} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLanguage="ja-JP" accessibilityLabel={lines.join('')} accessibilityHint="押すと閉じます"
          onPress={() => finishTip(id)} onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)}
          style={{
            flexDirection: 'row', alignItems: 'center', gap: tip.between, alignSelf: points === 'up' ? 'center' : 'flex-start', marginRight: -spill,
            paddingVertical: tip.inset, paddingHorizontal: space.lg, borderRadius: radius.outer, backgroundColor: colors.tip,
          }}>
          <AppText variant="button" tone="onTip">{lines.join('\n')}</AppText>
          <Icon name="close" tone="onTip" size="mark" scale={textScale} />
        </Pressable>
      </View>
    </Animated.View>
  );
}
