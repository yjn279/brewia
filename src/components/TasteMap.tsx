import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, PixelRatio, Pressable, StyleSheet, View, useWindowDimensions, type HostInstance } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { useReduceMotion } from './Fade';
import { Icon } from './Icon';
import { describeTaste, sameTaste, tasteAxis, tasteCell, tasteFromCell, tasteSize, TASTE_INDICES, type TasteValue } from './taste';

type Taster = { name: string; taste: TasteValue | null };

type TasteMapProps = {
  // people は飲んだ人全員（名前の列の順）、selected はそのうち味わいを選んでいる人の番号。
  people: readonly Taster[];
  selected: number;
  onChange: (taste: TasteValue | null) => void;
  disabled?: boolean;
};

const CENTER: TasteValue = { strength: 0, bias: 0 };
const cells = TASTE_INDICES.flatMap((row) => TASTE_INDICES.map((column) => ({ key: `${row}-${column}`, row, column, taste: tasteFromCell(row, column) })));
const AnimatedText = Animated.createAnimatedComponent(AppText);

function haptic(feedback: Promise<void>) {
  feedback.catch((cause: unknown) => console.error('触覚の反応を返せませんでした。', cause));
}

// motion は、ばねか、一定の時間（ミリ秒）。still は「視差効果を減らす」の設定で、動かさずに切り替える。
// from は出始めの値。文字の色はネイティブの駆動で動かせないので、useNativeDriver を切る。
type Moving = { motion: { stiffness: number; damping: number; mass: number } | number; still: boolean; from?: number; useNativeDriver?: boolean };

// target へ動く値。ばねで動いている途中に行き先が変わると、その速さのまま新しい先へ向かう。
function useMoving(target: number, { motion, still, from = target, useNativeDriver = true }: Moving): Animated.Value {
  const [value] = useState(() => new Animated.Value(from));
  const heading = useRef(from);
  useEffect(() => {
    if (heading.current === target) return;
    heading.current = target;
    if (still) value.setValue(target);
    else if (typeof motion === 'number') Animated.timing(value, { toValue: target, duration: motion, useNativeDriver }).start();
    else Animated.spring(value, { toValue: target, ...motion, useNativeDriver }).start();
  }, [value, target, motion, still, useNativeDriver]);
  return value;
}

// 3 つの行（か列）の中心。
function useCenters([first, second, third]: readonly number[], ratio: number, still: boolean) {
  const moving = { motion: useTheme().motion.tasteSpring, still };
  const at = (center: number) => PixelRatio.roundToNearestPixel(center * ratio);
  return [useMoving(at(first), moving), useMoving(at(second), moving), useMoving(at(third), moving)];
}

// 中心を (x, y) に置いた枠。粒に付いて動くが、中身の大きさは変わらない。中身が縮まないよう、枠は図と同じ大きさに取る。width は、中身を並べる幅を決めるとき。
function At({ x, y, width, children }: { x: Animated.Value | number; y: Animated.Value | number; width?: number; children: ReactNode }) {
  const { side } = useTheme().tasteMap.beads;
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden style={{
      position: 'absolute', left: -(width ?? side) / 2, top: -side / 2, width: width ?? side, height: side, alignItems: 'center', justifyContent: 'center',
      transform: [{ translateX: x }, { translateY: y }],
    }}>
      {children}
    </Animated.View>
  );
}

// 1 つの粒。いちばん大きいとき（largest）の大きさで描き、縮めて size にする。ratio は、図の実際の大きさの倍率。書き換えられないときは、選んだ粒のほかを薄くする。
function Bead({ x, y, size, largest, ratio, color, chosen, touched, disabled, still }: {
  x: Animated.Value; y: Animated.Value; size: number; largest: number; ratio: number; color: string; chosen: boolean; touched: boolean; disabled: boolean; still: boolean;
}) {
  const { motion, opacity, tasteMap } = useTheme();
  const scale = useMoving((size / largest) * (touched && !chosen ? tasteMap.touch : 1), { motion: chosen ? motion.tastePop : motion.tasteSpring, still });
  const shown = useMoving(disabled && !chosen ? opacity.locked : opacity.resting, { motion: motion.fade, still });
  const diameter = largest * ratio;
  return (
    <Animated.View style={{
      position: 'absolute', left: -diameter / 2, top: -diameter / 2, width: diameter, height: diameter, borderRadius: diameter / 2,
      backgroundColor: color, opacity: shown, zIndex: chosen ? 1 : 0, transform: [{ translateX: x }, { translateY: y }, { scale }],
    }} />
  );
}

// 真ん中の粒の点。
function Goal({ shown, still }: { shown: boolean; still: boolean }) {
  const { colors, motion, opacity, radius, tasteMap: { goal } } = useTheme();
  const visible = useMoving(shown ? opacity.resting : opacity.hidden, { motion: motion.tasteTint, still });
  return <Animated.View style={{ width: goal, height: goal, borderRadius: radius.full, backgroundColor: colors.tasteGoal, opacity: visible }} />;
}

// 軸の言葉。選んだ行か列の言葉だけが濃くなる。
function AxisWord({ word, hot, still }: { word: string; hot: boolean; still: boolean }) {
  const { colors, motion, tasteMap } = useTheme();
  const tone = useMoving(hot ? 1 : 0, { motion: motion.tasteTint, still, useNativeDriver: false });
  const color = tone.interpolate({ inputRange: [0, 1], outputRange: [colors.textMuted, colors.text] });
  return <AnimatedText variant="overline" maxScale={tasteMap.axis.scale} style={{ color }}>{word}</AnimatedText>;
}

// 飲んだ人の名前の札。味わいを選んでいる人の札だけを濃くする。
function NameTag({ name, selected, still }: { name: string; selected: boolean; still: boolean }) {
  const { colors, motion, radius, tasteMap: { tag } } = useTheme();
  const shown = useMoving(1, { motion: motion.fade, still, from: 0 });
  return (
    <Animated.View style={{
      maxWidth: '100%', paddingHorizontal: tag.paddingHorizontal, paddingVertical: tag.paddingVertical, borderRadius: radius.full,
      backgroundColor: selected ? colors.primary : colors.surface,
      opacity: shown, transform: [{ scale: shown.interpolate({ inputRange: [0, 1], outputRange: [tag.from, 1] }) }],
    }}>
      <AppText variant="overline" tone={selected ? 'onPrimary' : 'text'} maxScale={tag.scale} numberOfLines={1}>{name}</AppText>
    </Animated.View>
  );
}

// 味わいを消すボタン。
function ClearButton({ shown, still, onPress }: { shown: boolean; still: boolean; onPress: () => void }) {
  const { motion, opacity, size } = useTheme();
  const visible = useMoving(shown ? opacity.resting : opacity.hidden, { motion: motion.fade, still });
  return (
    <Animated.View pointerEvents={shown ? 'auto' : 'none'} accessibilityElementsHidden={!shown} style={{ opacity: visible }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLanguage="ja-JP"
        accessibilityLabel="味わいを消す"
        onPress={onPress}
        style={({ pressed }) => ({ width: size.touch, height: size.touch, alignItems: 'center', justifyContent: 'center', opacity: pressed ? opacity.pressed : opacity.resting })}
      >
        <Icon name="clear" tone="tickMajor" size="clear" />
      </Pressable>
    </Animated.View>
  );
}

// 味わいの 3×3 の図。縦が濃さ（上が濃い）、横が味の偏り（左が酸味）。9 つの粒のどれかを押すと selected の人の味わいが決まり、
// その粒がふくらんで、ほかの粒は離れるほど小さくなる。飲んだ人が 2 人以上いれば、全員の名前の札をそれぞれの粒に置く。
// 選んだ味わいは呼び出し元に渡すだけで、保存は呼び出し元が行う。
export function TasteMap(props: TasteMapProps) {
  const theme = useTheme();
  const { axis } = theme.tasteMap;
  const { fontScale } = useWindowDimensions();
  const scale = Math.min(fontScale, axis.scale);
  const word = { width: axis.width * scale, height: theme.typography.overline.lineHeight * scale };
  // 粒を並べる正方形の一辺。はじめは配置が済んだ直後に枠から読み、文字の大きさが変わったときは知らせで受け取る。
  const [side, setSide] = useState<number | null>(null);
  const measure = useCallback((frame: HostInstance | null) => { if (frame) setSide(frame.getBoundingClientRect().width); }, []);
  return (
    <View style={{ paddingLeft: word.width + axis.gap, paddingBottom: word.height + axis.gap }}>
      <View ref={measure} onLayout={({ nativeEvent: { layout } }) => setSide(layout.width)} style={{ aspectRatio: 1 }}>
        {side !== null && <Beads {...props} side={side} axisX={-axis.gap - word.width / 2} axisY={side + axis.gap + word.height / 2} />}
      </View>
    </View>
  );
}

// 図の中身。side は正方形の一辺、axisX は縦の軸の言葉の中心、axisY は横の軸の言葉の中心。
// 粒の上に、粒に付いて動く点・言葉・札を重ね、その上に押せる範囲を敷く。押せる範囲は動かさず、味わいが変わったときに置き直す。
function Beads({ people, selected, onChange, disabled = false, side, axisX, axisY }: TasteMapProps & { side: number; axisX: number; axisY: number }) {
  const theme = useTheme();
  const { beads, tag } = theme.tasteMap;
  const still = useReduceMotion();
  const [touched, setTouched] = useState<TasteValue | null>(null);
  const person = people[selected];
  const value = person.taste;
  const chosen = value === null ? { row: null, column: null } : tasteCell(value);
  const ratio = side / beads.side;
  const rows = tasteAxis(beads, chosen.row);
  const columns = tasteAxis(beads, chosen.column);
  const x = useCenters(columns.centers, ratio, still);
  const y = useCenters(rows.centers, ratio, still);
  const drinkers = (taste: TasteValue) => people.filter((candidate) => sameTaste(candidate.taste, taste));
  const tagged = (taste: TasteValue) => (people.length > 1 ? drinkers(taste) : []);
  const choose = (taste: TasteValue) => {
    if (sameTaste(value, taste)) return;
    haptic(sameTaste(taste, CENTER) ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    onChange(taste);
  };
  return (
    <>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 0 }]}>
        {cells.map(({ key, row, column, taste }) => (
          <Bead key={key} x={x[column]} y={y[row]} color={theme.tasteColors[row][column]}
            size={Math.max(tasteSize(beads, value, taste), tagged(taste).length > 0 ? tag.bead : 0)} largest={beads.sizes[0][0]} ratio={ratio}
            chosen={sameTaste(value, taste)} touched={sameTaste(touched, taste)} disabled={disabled} still={still} />
        ))}
      </View>
      <At x={x[1]} y={y[1]}><Goal shown={!disabled && tagged(CENTER).length === 0} still={still} /></At>
      <At x={axisX} y={y[0]}><AxisWord word="濃い" hot={chosen.row === 0} still={still} /></At>
      <At x={axisX} y={y[2]}><AxisWord word="薄い" hot={chosen.row === 2} still={still} /></At>
      <At x={x[0]} y={axisY}><AxisWord word="酸味" hot={chosen.column === 0} still={still} /></At>
      <At x={x[2]} y={axisY}><AxisWord word="苦味" hot={chosen.column === 2} still={still} /></At>
      {cells.map(({ key, row, column, taste }) => (
        <At key={key} x={x[column]} y={y[row]} width={(sameTaste(value, taste) ? tag.chosenWidth : tag.width) * ratio}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: tag.gap }}>
            {tagged(taste).map((drinker) => <NameTag key={drinker.name} name={drinker.name} selected={drinker === person} still={still} />)}
          </View>
        </At>
      ))}
      {cells.map(({ key, row, column, taste }) => (
        <Pressable
          key={key}
          accessibilityRole="button"
          accessibilityLanguage="ja-JP"
          accessibilityLabel={describeTaste(taste)}
          accessibilityValue={{ text: drinkers(taste).map((drinker) => drinker.name).join('、') }}
          accessibilityState={{ selected: sameTaste(value, taste), disabled }}
          disabled={disabled}
          onPressIn={() => setTouched(taste)}
          // 続けて別の粒に触れると、前の粒から離れた知らせが後に届く。
          onPressOut={() => setTouched((current) => (sameTaste(current, taste) ? null : current))}
          onPress={() => choose(taste)}
          style={{
            position: 'absolute', left: columns.edges[column] * ratio, top: rows.edges[row] * ratio,
            width: (columns.edges[column + 1] - columns.edges[column]) * ratio, height: (rows.edges[row + 1] - rows.edges[row]) * ratio,
          }}
        />
      ))}
      <View style={{ position: 'absolute', left: axisX - theme.size.touch / 2, top: axisY - theme.size.touch / 2 }}>
        <ClearButton shown={value !== null && !disabled} still={still} onPress={() => { haptic(Haptics.selectionAsync()); onChange(null); }} />
      </View>
    </>
  );
}

// 一覧などに添える小さな印。図と同じ並びを縮め、味わいの粒だけに色を付ける。読み上げは置かれた場所のラベルが担う。
// tinted は提案を反映するボタンの中の印で、薄い粒をそのボタンに合わせた色にする。
export function TasteMark({ value, tinted = false }: { value: TasteValue | null; tinted?: boolean }) {
  const { colors, radius, tasteColors, tasteMark: { beads, goal } } = useTheme();
  const chosen = value === null ? { row: null, column: null } : tasteCell(value);
  const x = tasteAxis(beads, chosen.column).centers;
  const y = tasteAxis(beads, chosen.row).centers;
  const disc = (row: number, column: number, size: number, color: string) => ({
    position: 'absolute', left: x[column] - size / 2, top: y[row] - size / 2, width: size, height: size, borderRadius: radius.full, backgroundColor: color,
  } as const);
  return (
    <View accessibilityElementsHidden style={{ width: beads.side, height: beads.side }}>
      {cells.map(({ key, row, column, taste }) => (
        <View key={key} style={disc(row, column, tasteSize(beads, value, taste), sameTaste(value, taste) ? tasteColors[row][column] : tinted ? colors.accentFaint : colors.faint)} />
      ))}
      {sameTaste(value, CENTER) && <View style={disc(1, 1, goal, colors.tasteGoal)} />}
    </View>
  );
}
