import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { Animated, PixelRatio, Pressable, StyleSheet, View, useWindowDimensions, type HostInstance } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { TasteCount } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Appear, Fade, useReduceMotion } from './Fade';
import { haptic } from './haptic';
import { Icon } from './Icon';
import { describeHistory, describeTaste, historySize, sameTaste, tasteAxis, tasteCell, tasteFromCell, tasteCount, tasteSize, TASTE_INDICES, type TasteValue } from './taste';

type Taster = { name: string; taste: TasteValue | null };

type TasteMapProps = {
  // people は飲んだ人全員（名前の列の順）、selected はそのうち味わいを選んでいる人の番号。
  people: readonly Taster[];
  selected: number;
  onChange: (taste: TasteValue | null) => void;
  // disabled は書き換えられない間（保存中など）。見た目を変えずに、押しても受けない。
  disabled?: boolean;
  // bead は、先頭の人（自分）の味わいの粒の、位置と大きさを測るための枠。未記録なら置かない。
  bead?: Ref<HostInstance>;
};

const CENTER: TasteValue = { strength: 0, bias: 0 };
const cells = TASTE_INDICES.flatMap((row) => TASTE_INDICES.map((column) => ({ key: `${row}-${column}`, row, column, taste: tasteFromCell(row, column) })));
const AnimatedText = Animated.createAnimatedComponent(AppText);

// motion は、ばねか、一定の時間（ミリ秒）。still は「視差効果を減らす」の設定で、動かさずに切り替える。
// from は出始めの値。文字の色はネイティブの駆動で動かせないので、useNativeDriver を切る。
type Moving = { motion: { stiffness: number; damping: number; mass: number } | number; still: boolean; from?: number; useNativeDriver?: boolean };

// target へ動く値。ばねで動いている途中に行き先が変わると、その速さのまま新しい先へ向かう。
// still では、行き先に置いた値を描き直しと同時に渡し、すべての粒を同じコマで切り替える（1 つずつ書き換えると、途中の並びが一瞬見える）。
function useMoving(target: number, { motion, still, from = target, useNativeDriver = true }: Moving): Animated.Value {
  const [value] = useState(() => new Animated.Value(from));
  const settled = useMemo(() => new Animated.Value(target), [target]);
  const heading = useRef(from);
  useEffect(() => {
    if (heading.current === target) return;
    heading.current = target;
    if (still) value.setValue(target);
    else if (typeof motion === 'number') Animated.timing(value, { toValue: target, duration: motion, useNativeDriver }).start();
    else Animated.spring(value, { toValue: target, ...motion, useNativeDriver }).start();
  }, [value, target, motion, still, useNativeDriver]);
  return still ? settled : value;
}

// 図の粒の、止まったときの直径。端が画素の途中に来ると円の端が平らに見えるので、画素の偶数倍にそろえる。
const diameterOf = (length: number) => 2 * PixelRatio.roundToNearestPixel(length / 2);

// 3 つの行（か列）の中心。
function useCenters([first, second, third]: readonly number[], ratio: number, still: boolean) {
  const moving = { motion: useTheme().motion.tasteSpring, still };
  const at = (center: number) => PixelRatio.roundToNearestPixel(center * ratio);
  return [useMoving(at(first), moving), useMoving(at(second), moving), useMoving(at(third), moving)];
}

// 中心を (x, y) に置いた枠。粒に付いて動くが、中身の大きさは変わらない。中身が縮まないよう、枠は図と同じ大きさに取る。width は、中身を並べる幅を決めるとき。
function At({ x, y, width, children }: { x: Animated.Value | number; y: Animated.Value | number; width?: number; children: ReactNode }) {
  const { side } = useTheme().tasteMap.beads;
  const frame = { width: width ?? side, height: side };
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden style={{
      ...frame, position: 'absolute', left: -frame.width / 2, top: -frame.height / 2, alignItems: 'center', justifyContent: 'center',
      transform: [{ translateX: x }, { translateY: y }],
    }}>
      {children}
    </Animated.View>
  );
}

// 1 つの粒。いちばん大きいとき（largest）の大きさで描き、縮めて size にする。from があれば、その大きさから size になる。
// ratio は、図の実際の大きさの倍率。
function Bead({ x, y, size, from = size, largest, ratio, color, chosen, touched = false, still }: {
  x: Animated.Value | number; y: Animated.Value | number; size: number; from?: number; largest: number; ratio: number; color: string;
  chosen: boolean; touched?: boolean; still: boolean;
}) {
  const { motion, tasteMap } = useTheme();
  const whole = (length: number) => diameterOf(length * ratio);
  const diameter = whole(largest);
  const scale = useMoving((whole(size) / diameter) * (touched && !chosen ? tasteMap.touch : 1), { motion: chosen ? motion.tastePop : motion.tasteSpring, still, from: whole(from) / diameter });
  return (
    <Animated.View style={{
      position: 'absolute', left: -diameter / 2, top: -diameter / 2, width: diameter, height: diameter, borderRadius: diameter / 2,
      backgroundColor: color, zIndex: chosen ? 1 : 0, transform: [{ translateX: x }, { translateY: y }, { scale }],
    }} />
  );
}

// 軸の言葉。選んだ行か列の言葉だけが濃くなる。
function AxisWord({ word, hot, still }: { word: string; hot: boolean; still: boolean }) {
  const { colors, motion, tasteMap } = useTheme();
  const tone = useMoving(hot ? 1 : 0, { motion: motion.tasteWord, still, useNativeDriver: false });
  const color = tone.interpolate({ inputRange: [0, 1], outputRange: [colors.textMuted, colors.text] });
  return <AnimatedText variant="overline" maxScale={tasteMap.axis.scale} style={{ color }}>{word}</AnimatedText>;
}

// 4 つの軸の言葉。x と y は 3 つの列と行の中心、chosen は選んだ粒の行と列。
function AxisWords({ x, y, axisX, axisY, chosen, still }: {
  x: readonly (Animated.Value | number)[]; y: readonly (Animated.Value | number)[]; axisX: number; axisY: number;
  chosen: { row: number | null; column: number | null }; still: boolean;
}) {
  return (
    <>
      <At x={axisX} y={y[0]}><AxisWord word="濃い" hot={chosen.row === 0} still={still} /></At>
      <At x={axisX} y={y[2]}><AxisWord word="薄い" hot={chosen.row === 2} still={still} /></At>
      <At x={x[0]} y={axisY}><AxisWord word="酸味" hot={chosen.column === 0} still={still} /></At>
      <At x={x[2]} y={axisY}><AxisWord word="苦味" hot={chosen.column === 2} still={still} /></At>
    </>
  );
}

// 真ん中（どちらもちょうどいい）の点。
export function Goal({ size }: { size: number }) {
  const { colors, radius } = useTheme();
  return <View style={{ width: size, height: size, borderRadius: radius.full, backgroundColor: colors.tasteGoal }} />;
}

// 飲んだ人の名前の札。味わいを選んでいる人の札だけを濃くする。
function NameTag({ name, selected }: { name: string; selected: boolean }) {
  const { colors, radius, tasteMap: { tag } } = useTheme();
  return (
    <Appear style={{
      maxWidth: '100%', paddingHorizontal: tag.paddingHorizontal, paddingVertical: tag.paddingVertical, borderRadius: radius.full,
      backgroundColor: selected ? colors.primary : colors.surface,
    }}>
      <AppText variant="overline" tone={selected ? 'onPrimary' : 'text'} maxScale={tag.scale} numberOfLines={1}>{name}</AppText>
    </Appear>
  );
}

// 粒を並べる正方形と、その左と下の軸の言葉の場所。size があれば正方形をその大きさにして左右の中央に置き、画面に入らなければ縮める。なければ幅いっぱいにする。
// 中身には、正方形の実際の一辺 side と、縦の軸の言葉の中心 axisX、横の軸の言葉の中心 axisY を渡す。
function Plot({ size, children }: { size?: number; children: (side: number, axisX: number, axisY: number) => ReactNode }) {
  const theme = useTheme();
  const { axis } = theme.tasteMap;
  const { fontScale } = useWindowDimensions();
  const scale = Math.min(fontScale, axis.scale);
  const word = { width: axis.width * scale, height: theme.typography.overline.lineHeight * scale };
  const left = word.width + axis.gap;
  // 粒を並べる正方形の一辺。はじめは配置が済んだ直後に枠から読み、文字の大きさが変わったときは知らせで受け取る。
  const [side, setSide] = useState<number | null>(null);
  const measure = useCallback((frame: HostInstance | null) => { if (frame) setSide(frame.getBoundingClientRect().width); }, []);
  return (
    <View style={{ width: size === undefined ? undefined : left + size, maxWidth: '100%', alignSelf: size === undefined ? undefined : 'center', paddingLeft: left, paddingBottom: word.height + axis.gap }}>
      <View ref={measure} onLayout={({ nativeEvent: { layout } }) => setSide(layout.width)} style={{ aspectRatio: 1 }}>
        {side !== null && children(side, -axis.gap - word.width / 2, side + axis.gap + word.height / 2)}
      </View>
    </View>
  );
}

// 味わいの 3×3 の図。縦が濃さ（上が濃い）、横が味の偏り（左が酸味）。9 つの粒のどれかを押すと selected の人の味わいが決まり、
// その粒がふくらんで、ほかの粒は離れるほど小さくなる。飲んだ人が 2 人以上いれば、全員の名前の札をそれぞれの粒に置く。
// 選んだ味わいは呼び出し元に渡すだけで、保存は呼び出し元が行う。
export function TasteMap(props: TasteMapProps) {
  return <Plot>{(side, axisX, axisY) => <Beads {...props} side={side} axisX={axisX} axisY={axisY} />}</Plot>;
}

// 図の中身。side は正方形の一辺、axisX は縦の軸の言葉の中心、axisY は横の軸の言葉の中心。
// 粒の上に、粒に付いて動く点・言葉・札を重ね、その上に押せる範囲を敷く。押せる範囲は動かさず、味わいが変わったときに置き直す。
function Beads({ people, selected, onChange, disabled = false, bead, side, axisX, axisY }: TasteMapProps & { side: number; axisX: number; axisY: number }) {
  const theme = useTheme();
  const { beads, goal, tag } = theme.tasteMap;
  const still = useReduceMotion();
  const [touched, setTouched] = useState<TasteValue | null>(null);
  const person = people[selected];
  const value = person.taste;
  const chosen = value === null ? { row: null, column: null } : tasteCell(value);
  const ratio = side / beads.side;
  const rows = tasteAxis(beads, chosen.row);
  const columns = tasteAxis(beads, chosen.column);
  const own = people[0].taste && tasteCell(people[0].taste);
  const x = useCenters(columns.centers, ratio, still);
  const y = useCenters(rows.centers, ratio, still);
  const drinkers = (taste: TasteValue) => people.filter((candidate) => sameTaste(candidate.taste, taste));
  const tagged = (taste: TasteValue) => (people.length > 1 ? drinkers(taste) : []);
  const beadSize = (taste: TasteValue) => Math.max(tasteSize(beads, value, taste), tagged(taste).length > 0 ? tag.bead : 0);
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
            size={beadSize(taste)} largest={beads.sizes[0][0]} ratio={ratio} chosen={sameTaste(value, taste)} touched={sameTaste(touched, taste)} still={still} />
        ))}
        {own && (
          <Disc ref={bead} x={PixelRatio.roundToNearestPixel(columns.centers[own.column] * ratio)} y={PixelRatio.roundToNearestPixel(rows.centers[own.row] * ratio)}
            size={diameterOf(beadSize(tasteFromCell(own.row, own.column)) * ratio)} />
        )}
      </View>
      <At x={x[1]} y={y[1]}>
        <Fade>
          {tagged(CENTER).length === 0 && <Goal size={goal} />}
        </Fade>
      </At>
      <AxisWords x={x} y={y} axisX={axisX} axisY={axisY} chosen={chosen} still={still} />
      {cells.map(({ key, row, column, taste }) => (
        <At key={key} x={x[column]} y={y[row]} width={(sameTaste(value, taste) ? tag.chosenWidth : tag.width) * ratio}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: tag.gap }}>
            {tagged(taste).map((drinker) => <NameTag key={drinker.name} name={drinker.name} selected={drinker === person} />)}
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
          accessibilityState={{ selected: sameTaste(value, taste) }}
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
      <Fade style={{ position: 'absolute', left: axisX - theme.size.touch / 2, top: axisY - theme.size.touch / 2 }}>
        {value !== null && (
          <Pressable
            accessibilityRole="button"
            accessibilityLanguage="ja-JP"
            accessibilityLabel="味わいを消す"
            disabled={disabled}
            onPress={() => { haptic(Haptics.selectionAsync()); onChange(null); }}
            style={({ pressed }) => ({
              width: theme.size.touch, height: theme.size.touch, alignItems: 'center', justifyContent: 'center',
              opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
            })}
          >
            <Icon name="clear" tone="tickMajor" size="clear" />
          </Pressable>
        )}
      </Fade>
    </>
  );
}

// これまでの味わい。9 つの粒は動かずに並び、選んだ回数が多いほど大きい。開いたときに点からふくらむ。読むだけで、全体を 1 つの要素として読み上げる。
export function TasteHistory({ counts }: { counts: readonly TasteCount[] }) {
  const { tasteColors, tasteHistory } = useTheme();
  const { side: size, centers, least, most, goal, goalFrom } = tasteHistory;
  const still = useReduceMotion();
  return (
    <View accessible accessibilityRole="image" accessibilityLanguage="ja-JP" accessibilityLabel="これまでの味わい" accessibilityValue={{ text: describeHistory(counts) }}>
      <Plot size={size}>
        {(side, axisX, axisY) => {
          const at = centers.map((center) => PixelRatio.roundToNearestPixel((center * side) / size));
          return (
            <>
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 0 }]}>
                {cells.map(({ key, row, column, taste }) => (
                  <Bead key={key} x={at[column]} y={at[row]} color={tasteColors[row][column]} size={historySize(tasteHistory, counts, taste)} from={least} largest={most}
                    ratio={side / size} chosen still={still} />
                ))}
              </View>
              {historySize(tasteHistory, counts, CENTER) >= goalFrom && <At x={at[1]} y={at[1]}><Goal size={goal} /></At>}
              <AxisWords x={at} y={at} axisX={axisX} axisY={axisY} chosen={{ row: null, column: null }} still={still} />
            </>
          );
        }}
      </Plot>
    </View>
  );
}

// 中心を (x, y) に置いた、動かない丸。小さな印の粒に使う。color がなければ見えず、位置と大きさを測るためだけに置く。
function Disc({ ref, x, y, size, color }: { ref?: Ref<HostInstance>; x: number; y: number; size: number; color?: string }) {
  return <View ref={ref} style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: useTheme().radius.full, backgroundColor: color }} />;
}

// 一覧に添える、これまでの味わいの小さな印。読み上げは置かれた場所の値が担う。
export function TasteHistoryMark({ counts }: { counts: readonly TasteCount[] }) {
  const { colors, tasteColors, tasteHistoryMark: mark } = useTheme();
  return (
    <View accessibilityElementsHidden style={{ width: mark.side, height: mark.side }}>
      {cells.map(({ key, row, column, taste }) => (
        <Disc key={key} x={mark.centers[column]} y={mark.centers[row]} size={historySize(mark, counts, taste)} color={tasteCount(counts, taste) > 0 ? tasteColors[row][column] : colors.faint} />
      ))}
    </View>
  );
}

// 一覧などに添える小さな印。図と同じ並びを縮め、味わいの粒だけに色を付ける。読み上げは置かれた場所のラベルが担う。
// tinted は提案を反映するボタンの中の印で、薄い粒をそのボタンに合わせた色にする。
// landing は、味わいの粒がほかの画面から飛んでくる印。ref は着地する粒で、waiting のあいだは場所だけを空け、着くとその粒はすぐに、残りは薄く現れる。
export function TasteMark({ value, tinted = false, landing }: {
  value: TasteValue | null; tinted?: boolean; landing?: { ref: Ref<HostInstance>; waiting: boolean };
}) {
  const { colors, opacity, tasteColors, tasteMark: { beads, goal } } = useTheme();
  const chosen = value && tasteCell(value);
  const x = tasteAxis(beads, chosen?.column ?? null).centers;
  const y = tasteAxis(beads, chosen?.row ?? null).centers;
  const rest = cells.filter(({ taste }) => !sameTaste(value, taste)).map(({ key, row, column, taste }) => (
    <Disc key={key} x={x[column]} y={y[row]} size={tasteSize(beads, value, taste)} color={tinted ? colors.accentFaint : colors.faint} />
  ));
  return (
    <View accessibilityElementsHidden style={{ width: beads.side, height: beads.side }}>
      {landing ? <Fade>{!landing.waiting && <>{rest}</>}</Fade> : rest}
      {chosen && (
        <View style={{ opacity: landing?.waiting ? opacity.hidden : opacity.resting }}>
          <Disc ref={landing?.ref} x={x[chosen.column]} y={y[chosen.row]} size={beads.sizes[0][0]} color={tasteColors[chosen.row][chosen.column]} />
          {sameTaste(value, CENTER) && <Disc x={x[1]} y={y[1]} size={goal} color={colors.tasteGoal} />}
        </View>
      )}
    </View>
  );
}
