import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { Animated, PixelRatio, Pressable, StyleSheet, View, useWindowDimensions, type HostInstance, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { TasteCount } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Fade, useReduceMotion } from './Fade';
import { haptic } from './haptic';
import { describeHistory, describeTaste, historySize, nameRows, namesInDisc, nameWidth, nearestTaste, sameTaste, tasteCell, tasteCount, tasteFromCell, tastePlane, TASTE_INDICES, type TasteValue } from './taste';

type Taster = { name: string; taste: TasteValue | null };

type TasteMapProps = {
  // people は飲んだ人全員（名前の列の順）、selected はそのうち味わいを選んでいる人の番号。
  people: readonly Taster[];
  selected: number;
  onChange: (taste: TasteValue | null) => void;
  // disabled は書き換えられない間（保存中など）。見た目を変えずに、押しても動かしても受けない。
  disabled?: boolean;
  // bead は、先頭の人（自分）の味わいの丸の、位置と大きさを測るための枠。未記録なら置かない。
  bead?: Ref<HostInstance>;
};

const CENTER: TasteValue = { strength: 0, bias: 0 };
const cells = TASTE_INDICES.flatMap((row) => TASTE_INDICES.map((column) => ({ key: `${row}-${column}`, row, column, taste: tasteFromCell(row, column) })));
const AnimatedText = Animated.createAnimatedComponent(AppText);

type Spring = { stiffness: number; damping: number; mass: number };
type Position = Animated.Value | Animated.AnimatedInterpolation<number> | number;
type Spot = { x: number; y: number };
const each = (of: (axis: 'x' | 'y') => number): Spot => ({ x: of('x'), y: of('y') });

// target へ動く値。motion は、ばねか、一定の時間（ミリ秒）。from は出始めの値。文字の色はネイティブの駆動で動かせないので、useNativeDriver を切る。
// still は「視差効果を減らす」の設定で、動かさずに、行き先に置いた値を描き直しと同時に渡す。
function useMoving(target: number, { motion, still, from = target, useNativeDriver = true }: { motion: Spring | number; still: boolean; from?: number; useNativeDriver?: boolean }): Animated.Value {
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

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;
// 丸の外から渡すもの。low と high は、丸の中心が動ける範囲。onMove は指で動かしているあいだ、onDrop は離したときに、丸の中心を受け取る。
type BallInput = { low: number; high: number; onMove: (spot: Spot) => void; onDrop: (spot: Spot) => void };

// 1 つの丸の動き。丸の中心は、home から、つかむ範囲（Grip）のスクロールの位置 pull を引いた所。指はスクロールだけを動かし、丸はネイティブの駆動で指に付いて動く。
// 指を離してもスクロールは戻さず、その位置 offset の分だけ home をずらして、丸を置く場所に合わせる。
class Ball {
  readonly pull: Animated.ValueXY;
  private readonly home: Animated.ValueXY;
  private input: BallInput | null = null;
  private shown = false;
  private held = false;
  private speed: Spot = { x: 0, y: 0 };

  constructor(private spot: Spot, public offset: Spot) {
    this.home = new Animated.ValueXY(each((axis) => spot[axis] + offset[axis]));
    this.pull = new Animated.ValueXY(offset);
  }

  center(low: number, high: number) {
    const within = (home: Animated.Value, pull: Animated.Value) => Animated.subtract(home, pull).interpolate({ inputRange: [low, high], outputRange: [low, high], extrapolate: 'clamp' });
    return { x: within(this.home.x, this.pull.x), y: within(this.home.y, this.pull.y) };
  }

  update(input: BallInput) {
    this.input = input;
  }

  // 丸を spot に置く。見えていた丸は、離したときの速さのまま滑る。見えていなかった丸と、「視差効果を減らす」（still）では、動かさずに置く。
  place(spot: Spot, { shown, still, spring }: { shown: boolean; still: boolean; spring: Spring }) {
    const slides = this.shown && shown && !still;
    const speed = this.speed;
    this.spot = spot;
    this.shown = shown;
    this.speed = { x: 0, y: 0 };
    const home = each((axis) => spot[axis] + this.offset[axis]);
    if (slides) Animated.spring(this.home, { toValue: home, velocity: speed, ...spring, useNativeDriver: true }).start();
    else this.home.setValue(home);
  }

  readonly begin = () => {
    this.held = true;
  };

  readonly follow = ({ nativeEvent: { contentOffset } }: ScrollEvent) => {
    if (this.held) this.require().onMove(this.at(contentOffset));
  };

  readonly end = ({ nativeEvent: { contentOffset, targetContentOffset = contentOffset, velocity } }: ScrollEvent) => {
    this.held = false;
    const spot = this.at(contentOffset);
    const free = each((axis) => this.spot[axis] + this.offset[axis] - contentOffset[axis]);
    this.offset = { x: targetContentOffset.x, y: targetContentOffset.y };
    // 指が面の外まで出ていたら、丸の見えている所から動かす。
    this.home.setValue(each((axis) => spot[axis] + contentOffset[axis]));
    // スクロールの速さは 1 ミリ秒あたりで、丸と逆向き。
    this.speed = each((axis) => (velocity && free[axis] === spot[axis] ? -velocity[axis] * 1000 : 0));
    this.require().onDrop(spot);
  };

  private at(offset: Spot): Spot {
    const { low, high } = this.require();
    return each((axis) => Math.min(high, Math.max(low, this.spot[axis] + this.offset[axis] - offset[axis])));
  }

  private require(): BallInput {
    if (!this.input) throw new Error('丸の動ける範囲が決まっていません。');
    return this.input;
  }
}

// 中心を (x, y) に置いた、一辺 size の枠。中身は枠の真ん中に置く。front は重なりの順で、大きいほど手前。
function At({ x, y, size, front = 0, children }: { x: Position; y: Position; size: number; front?: number; children: ReactNode }) {
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden style={{
      width: size, height: size, position: 'absolute', left: -size / 2, top: -size / 2, alignItems: 'center', justifyContent: 'center', zIndex: front,
      transform: [{ translateX: x }, { translateY: y }],
    }}>
      {children}
    </Animated.View>
  );
}

// 中心を (x, y) に置いた、動かない丸。color がなければ見えず、位置と大きさを測るためだけに置く。
function Disc({ ref, x, y, size, color }: { ref?: Ref<HostInstance>; x: number; y: number; size: number; color?: string }) {
  return <View ref={ref} pointerEvents="none" style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

// 中心を (x, y) に置いた、大きさの変わる丸。largest の大きさで描き、縮めて size にする。from があれば、その大きさから size になる。
function Bead({ x, y, size, from = size, largest, color, still }: { x: number; y: number; size: number; from?: number; largest: number; color: string; still: boolean }) {
  const scale = useMoving(size / largest, { motion: useTheme().motion.spring, still, from: from / largest });
  return (
    <Animated.View pointerEvents="none" style={{
      position: 'absolute', left: x - largest / 2, top: y - largest / 2, width: largest, height: largest, borderRadius: largest / 2, backgroundColor: color, transform: [{ scale }],
    }} />
  );
}

// 真ん中で交わる 2 本の線。一辺 side の正方形の真ん中に置く。half は線の半分の長さ、line は太さ。head があれば、両端にその長さの矢印の先を付ける。
function Axes({ side, half, line, head = 0, color }: { side: number; half: number; line: number; head?: number; color: string }) {
  const stroke = { position: 'absolute', height: line, borderRadius: line / 2, backgroundColor: color } as const;
  const thickness = 2 * head + line;
  // 先の片側の線。矢印の端から、45 度に head だけ戻る。
  const edge = head * Math.SQRT2 + line;
  const inset = (head + line - edge) / 2;
  return ['0deg', '90deg'].map((rotate) => (
    <View key={rotate} pointerEvents="none" style={{ position: 'absolute', left: side / 2 - half, top: (side - thickness) / 2, width: 2 * half, height: thickness, transform: [{ rotate }] }}>
      <View style={[stroke, { left: 0, right: 0, top: head }]} />
      {head > 0 && ([['left', 'top', '-45deg'], ['left', 'bottom', '45deg'], ['right', 'top', '45deg'], ['right', 'bottom', '-45deg']] as const).map(([end, across, angle]) => (
        <View key={end + across} style={[stroke, { width: edge, [end]: inset, [across]: head / 2, transform: [{ rotate: angle }] }]} />
      ))}
    </View>
  ));
}

// 図の中の小さな文字。on になると、色が from から to へ変わる。bold は太さ、maxScale は拡大の上限。
function Word({ word, from, to, on, bold, maxScale, still }: { word: string; from: string; to: string; on: boolean; bold: boolean; maxScale: number; still: boolean }) {
  const tone = useMoving(on ? 1 : 0, { motion: useTheme().motion.tone, still, useNativeDriver: false });
  const color = tone.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  return <AnimatedText variant={bold ? 'overline' : 'caption'} maxScale={maxScale} numberOfLines={1} style={{ color }}>{word}</AnimatedText>;
}

type PlaneSpace = Pick<ReturnType<typeof tastePlane>, 'disc' | 'centers' | 'edges'> & { side: number };

// 味わいの平面。2 本の両端矢印と、その先の脇の軸の言葉を描く。chosen は選んでいる味わいで、その側の言葉を濃くする。plate は、押せる面を敷くか。
// size があれば一辺をその長さにして左右の中央に置き、画面に入らなければ縮める。なければ幅いっぱいにする。
// 中身には、左上を基準にした、一辺 side、丸の直径 disc、3 つの行（か列）の中心 centers、押せる範囲の境目 edges を渡す。
function Plane({ size, plate = false, chosen = null, children }: { size?: number; plate?: boolean; chosen?: TasteValue | null; children: (plane: PlaneSpace) => ReactNode }) {
  const { colors, radius, tasteMap, typography } = useTheme();
  const still = useReduceMotion();
  const { fontScale } = useWindowDimensions();
  const scale = Math.min(fontScale, tasteMap.word.scale);
  const word = { width: tasteMap.word.width * scale, height: typography.overline.lineHeight * scale };
  // はじめは配置が済んだ直後に枠から読み、大きさが変わったときは知らせで受け取る。
  const [side, setSide] = useState<number | null>(null);
  const measure = useCallback((frame: HostInstance | null) => { if (frame) setSide(frame.getBoundingClientRect().width); }, []);
  const plane = side === null ? null : { side, ...tastePlane({ ...tasteMap, word }, side) };
  return (
    <View ref={measure} onLayout={({ nativeEvent: { layout } }) => setSide(layout.width)} style={{
      width: size, maxWidth: '100%', aspectRatio: 1, alignSelf: size === undefined ? undefined : 'center',
      borderRadius: radius.outer, backgroundColor: plate ? colors.surface : undefined,
    }}>
      {plane && (
        <>
          <Axes side={plane.side} half={plane.half} {...tasteMap.arrow} color={colors.tickMajor} />
          {([['濃い', 'strong', chosen?.strength === 1], ['薄い', 'weak', chosen?.strength === -1], ['酸味', 'sour', chosen?.bias === -1], ['苦味', 'bitter', chosen?.bias === 1]] as const).map(([name, end, hot]) => (
            <At key={name} {...plane.words[end]} size={2 * word.width}>
              <Word word={name} from={colors.textMuted} to={colors.text} on={hot} bold maxScale={tasteMap.word.scale} still={still} />
            </At>
          ))}
          {children({
            side: plane.side, edges: plane.edges,
            centers: plane.centers.map((center) => PixelRatio.roundToNearestPixel(center)),
            // 円の端が画素の途中に来ると平らに見えるので、直径を画素の偶数倍にそろえる。
            disc: 2 * PixelRatio.roundToNearestPixel(plane.disc / 2),
          })}
        </>
      )}
    </View>
  );
}

// 味わいの図。縦が濃さ（上が濃い）、横が味の偏り（左が酸味）の面で、selected の人の丸を 9 か所のどこかに置いて味わいを決める。
// 未記録の丸は、うすい色で真ん中にある。つかんで動かすか、置く場所を押すと決まり、置いた場所をもう一度押すと未記録に戻る。
// 選んだ味わいは呼び出し元に渡すだけで、保存は呼び出し元が行う。
export function TasteMap(props: TasteMapProps) {
  // 丸をつかんで動かしているあいだの、いま離すと収まる場所。
  const [near, setNear] = useState<TasteValue | null>(null);
  return <Plane plate chosen={near ?? props.people[props.selected].taste}>{(plane) => <Cups {...props} plane={plane} near={near} setNear={setNear} />}</Plane>;
}

// 面の上の丸と、選べる場所の点と、押せる範囲。
function Cups({ people, selected, onChange, disabled = false, bead, plane, near, setNear }: TasteMapProps & { plane: PlaneSpace; near: TasteValue | null; setNear: (taste: TasteValue | null) => void }) {
  const { colors, tasteMap, typography } = useTheme();
  const { centers, edges, disc } = plane;
  const { fontScale } = useWindowDimensions();
  const still = useReduceMotion();
  const [touched, setTouched] = useState<TasteValue | null>(null);
  const person = people[selected];
  const value = person.taste;
  const own = people[0].taste && tasteCell(people[0].taste);
  // その場所の人。丸を動かしているあいだ、その人はどの場所にもいない。
  const drinkers = (taste: TasteValue) => people.filter((candidate) => sameTaste(candidate.taste, taste) && (near === null || candidate !== person));
  const spotOf = (taste: TasteValue) => { const { row, column } = tasteCell(taste); return { x: centers[column], y: centers[row] }; };
  // 未記録の丸の場所。真ん中にほかの人の丸があれば、後ろにずらして見せる。
  const behind = drinkers(CENTER).some((candidate) => candidate !== person) ? tasteMap.behind * disc : 0;
  const { most, least, margin, scale } = tasteMap.names;
  const text = Math.min(fontScale, scale);
  const line = typography.caption.lineHeight * text;
  const rows = nameRows(disc, line, { most, least: least * typography.caption.fontSize * text + 2 * margin });
  const rowsOf = (mates: readonly Taster[]) => {
    const { shown, rest } = namesInDisc(mates, person, rows);
    const count = shown.length + (rest > 0 ? 1 : 0);
    return { shown, rest, down: (index: number) => (index - (count - 1) / 2) * line, width: nameWidth(disc, line, count) - 2 * margin };
  };
  const decide = (taste: TasteValue | null) => {
    haptic(taste === null ? Haptics.selectionAsync() : sameTaste(taste, CENTER) ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    onChange(taste);
  };
  const tap = (taste: TasteValue) => decide(sameTaste(value, taste) ? null : taste);
  const move = (spot: Spot) => {
    const next = nearestTaste(centers, spot);
    if (sameTaste(near, next)) return;
    if (near !== null) haptic(Haptics.selectionAsync());
    setNear(next);
  };
  const drop = (spot: Spot) => {
    const taste = nearestTaste(centers, spot);
    setNear(null);
    if (!disabled && !sameTaste(value, taste)) decide(taste);
  };
  return (
    <>
      {cells.map(({ key, row, column, taste }) => (
        <Bead key={key} x={centers[column]} y={centers[row]} size={sameTaste(near, taste) ? tasteMap.near : near !== null ? tasteMap.point : sameTaste(touched, taste) ? tasteMap.near : 0}
          largest={tasteMap.near} color={colors.tickMajor} still={still} />
      ))}
      {people.map((candidate) => {
        const mine = candidate === person;
        const moving = mine && near !== null;
        const idle = candidate.taste === null && !moving;
        const mates = candidate.taste === null || moving ? [candidate] : drinkers(candidate.taste);
        const { shown, down, width } = rowsOf(mates);
        const index = shown.indexOf(candidate);
        return (
          <Cup key={candidate.name} plane={plane} spot={candidate.taste ? spotOf(candidate.taste) : { x: centers[1] + behind, y: centers[1] + behind }}
            look={idle ? 'idle' : mine ? 'mine' : 'guest'} shown={mine || candidate.taste !== null} behind={idle && behind > 0} moving={moving} still={still}
            label={people.length > 1 && index >= 0 && !(idle && behind > 0) ? { name: candidate.name, down: down(index), width, bold: mine, lit: !idle && mates.includes(person) } : null}
            grip={mine ? { disabled, onTap: (spot) => tap(nearestTaste(centers, spot)), onMove: move, onDrop: drop } : null} />
        );
      })}
      {cells.map(({ key, taste }) => {
        const mates = drinkers(taste);
        const { shown, rest, down } = rowsOf(mates);
        const { x, y } = spotOf(taste);
        return rest > 0 && (
          <At key={key} x={x} y={y + down(shown.length)} size={disc} front={3}>
            <Word word={`+${rest}`} from={colors.text} to={colors.onAccent} on={mates.includes(person)} bold={false} maxScale={scale} still={still} />
          </At>
        );
      })}
      {own && <Disc ref={bead} x={centers[own.column]} y={centers[own.row]} size={disc} />}
      {cells.map(({ key, row, column, taste }) => (
        <Pressable
          key={key}
          accessibilityRole="button"
          accessibilityLanguage="ja-JP"
          accessibilityLabel={describeTaste(taste)}
          accessibilityValue={{ text: people.filter((candidate) => sameTaste(candidate.taste, taste)).map(({ name }) => name).join('、') }}
          accessibilityHint={sameTaste(value, taste) ? 'もう一度押すと取り消します' : undefined}
          accessibilityState={{ selected: sameTaste(value, taste) }}
          disabled={disabled}
          onPressIn={() => setTouched(taste)}
          // 続けて別の場所に触れると、前の場所から離れた知らせが後に届く。
          onPressOut={() => setTouched((current) => (sameTaste(current, taste) ? null : current))}
          onPress={() => tap(taste)}
          style={{ position: 'absolute', left: edges[column], top: edges[row], width: edges[column + 1] - edges[column], height: edges[row + 1] - edges[row], zIndex: 4 }}
        />
      ))}
    </>
  );
}

type GripInput = { disabled: boolean; onTap: (spot: Spot) => void; onMove: (spot: Spot) => void; onDrop: (spot: Spot) => void };

// 1 人の丸と、その中の名前。look は、未記録（idle）、選んでいる人（mine）、ほかの人（guest）の見た目。behind は、真ん中のほかの人の丸の後ろに置くか。
// label の down は真ん中の行からの上下のずれ、width は幅の上限、lit は選んでいる人のいる濃い丸の上か。grip は選んでいる人の丸だけが持ち、つかんで動かせる。
function Cup({ plane: { side, disc }, spot: { x, y }, look, shown, behind, moving, label, grip, still }: {
  plane: PlaneSpace; spot: Spot; look: 'idle' | 'mine' | 'guest'; shown: boolean; behind: boolean; moving: boolean;
  label: { name: string; down: number; width: number; bold: boolean; lit: boolean } | null; grip: GripInput | null; still: boolean;
}) {
  const { colors, motion, opacity, tasteMap } = useTheme();
  const [ball] = useState(() => new Ball({ x, y }, { x: tasteMap.play, y: tasteMap.play }));
  const [low, high] = [disc / 2, side - disc / 2];
  const center = useMemo(() => ball.center(low, high), [ball, low, high]);
  // 離した回数。元の場所に離したときも、丸をその場所へ戻す。
  const [drops, setDrops] = useState(0);
  const [held, setHeld] = useState(false);
  useLayoutEffect(() => { ball.place({ x, y }, { shown, still, spring: motion.spring }); }, [ball, x, y, shown, drops, still, motion]);
  const presence = useMoving(shown ? opacity.resting : opacity.hidden, { motion: motion.tone, still });
  const tone = useMoving(look === 'mine' ? 1 : 0, { motion: motion.tone, still });
  const scale = useMoving(grip && (held || moving) ? 1 + tasteMap.hold / disc : 1, { motion: motion.spring, still });
  const down = useMoving(label?.down ?? 0, { motion: motion.spring, still });
  const round = { width: disc, height: disc, borderRadius: disc / 2 };
  return (
    <>
      <At {...center} size={disc} front={behind ? 0 : look === 'guest' ? 1 : 2}>
        {/* 未記録の丸は選んでいる人の分だけを出すので、人を替えたときに、途中を見せずに入れ替える。 */}
        <Animated.View style={{ ...round, backgroundColor: look === 'idle' ? colors.faint : colors.accentFaint, opacity: look === 'idle' ? (shown ? opacity.resting : opacity.hidden) : presence, transform: [{ scale }] }}>
          <Animated.View style={{ ...round, backgroundColor: colors.accent, opacity: tone }} />
        </Animated.View>
      </At>
      {label && shown && (
        <At {...center} size={disc} front={3}>
          <Animated.View style={{ maxWidth: label.width, transform: [{ translateY: down }] }}>
            <Word word={label.name} from={colors.text} to={colors.onAccent} on={label.lit} bold={label.bold} maxScale={tasteMap.names.scale} still={still} />
          </Animated.View>
        </At>
      )}
      {grip && <Grip {...grip} ball={ball} spot={{ x, y }} size={disc + 2 * tasteMap.reach} range={{ low, high }} onHold={setHeld} onDrop={(at) => { setDrops((count) => count + 1); grip.onDrop(at); }} />}
    </>
  );
}

// 丸をつかむ範囲。四方に遊びを持つ縦横のスクロールで、触れた指はどの向きに動かしてもこのスクロールが取り、本文の送り・戻るスワイプ・タブのページ送りは始まらない。
// スクロールの位置は丸の中心の計算（Ball）に入っているので、丸は指に付いて動く。動かさずに離したら、押した位置を onTap に渡す。
function Grip({ ball, spot, size, range: { low, high }, disabled, onHold, onTap, onMove, onDrop }: GripInput & {
  ball: Ball; spot: Spot; size: number; range: { low: number; high: number }; onHold: (held: boolean) => void;
}) {
  const { play } = useTheme().tasteMap;
  const frame = useRef<HostInstance>(null);
  const [offset] = useState(() => ball.offset);
  const [follow] = useState(() => Animated.event([{ nativeEvent: { contentOffset: { x: ball.pull.x, y: ball.pull.y } } }], { useNativeDriver: true, listener: ball.follow }));
  useLayoutEffect(() => { ball.update({ low, high, onMove, onDrop }); });
  const tap = (pageX: number, pageY: number) => {
    const rect = frame.current?.getBoundingClientRect();
    if (!rect) throw new Error('丸をつかむ範囲が置かれていません。');
    onTap({ x: spot.x + pageX - rect.left - size / 2, y: spot.y + pageY - rect.top - size / 2 });
  };
  return (
    <View ref={frame} accessibilityElementsHidden style={{ position: 'absolute', left: spot.x - size / 2, top: spot.y - size / 2, width: size, height: size, zIndex: 5 }}>
      <Animated.ScrollView
        horizontal
        style={StyleSheet.absoluteFill}
        contentContainerStyle={{ width: 2 * play + size, height: 2 * play + size }}
        contentOffset={offset}
        bounces={false}
        // 指を離したら、惰性で動かさずに止める。そのあとの動きは、丸のばねが受け持つ。
        decelerationRate={0}
        scrollsToTop={false}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={1}
        onScroll={follow}
        onScrollBeginDrag={ball.begin}
        onScrollEndDrag={ball.end}
      >
        <Pressable accessible={false} disabled={disabled} onPressIn={() => onHold(true)} onPressOut={() => onHold(false)}
          onPress={({ nativeEvent: { pageX, pageY } }) => tap(pageX, pageY)} style={StyleSheet.absoluteFill} />
      </Animated.ScrollView>
    </View>
  );
}

// これまでの味わい。味わいの図と同じ平面に、選んだ回数が多いほど大きい丸を置き、選んだことのない場所は灰色の点にする。
// 開いたときに点からふくらむ。読むだけなので面を敷かず、全体を 1 つの要素として読み上げる。
export function TasteHistory({ counts }: { counts: readonly TasteCount[] }) {
  const { colors, tasteHistory } = useTheme();
  const still = useReduceMotion();
  return (
    <View accessible accessibilityRole="image" accessibilityLanguage="ja-JP" accessibilityLabel="これまでの味わい" accessibilityValue={{ text: describeHistory(counts) }}>
      <Plane size={tasteHistory.side}>
        {({ centers }) => cells.map(({ key, row, column, taste }) => (
          <Bead key={key} x={centers[column]} y={centers[row]} size={historySize(tasteHistory, counts, taste)} from={tasteHistory.least} largest={tasteHistory.most}
            color={tasteCount(counts, taste) > 0 ? colors.accent : colors.faint} still={still} />
        ))}
      </Plane>
    </View>
  );
}

// 小さな印の、角の丸い地と十字の線。未記録（empty）では線を薄くする。tinted は、提案を反映するボタンの中で、ボタンに合わせた色にする。
function MarkPlate({ empty, tinted = false }: { empty: boolean; tinted?: boolean }) {
  const { colors, tasteMark: { side, radius, half, line } } = useTheme();
  return (
    <View style={{ width: side, height: side, borderRadius: radius, backgroundColor: tinted ? colors.accentFaint : colors.surfacePressed }}>
      <Axes side={side} half={half} line={line} color={empty ? colors.tick : colors.tickMajor} />
    </View>
  );
}

// 一覧に添える、これまでの味わいの小さな印。選んだことのある場所だけに、回数が多いほど大きい丸を置く。読み上げは置かれた場所の値が担う。
export function TasteHistoryMark({ counts }: { counts: readonly TasteCount[] }) {
  const { colors, tasteMark: { side, centers, history } } = useTheme();
  return (
    <View accessibilityElementsHidden style={{ width: side, height: side }}>
      <MarkPlate empty={counts.length === 0} />
      {cells.filter(({ taste }) => tasteCount(counts, taste) > 0).map(({ key, row, column, taste }) => (
        <Disc key={key} x={centers[column]} y={centers[row]} size={historySize(history, counts, taste)} color={colors.accent} />
      ))}
    </View>
  );
}

// 一覧などに添える、味わいの図を縮めた小さな印。未記録では、丸を置かない。読み上げは置かれた場所のラベルが担う。
// tinted は提案を反映するボタンの中の印。
// landing は、味わいの丸がほかの画面から飛んでくる印。ref は着地する丸で、waiting のあいだは場所だけを空け、着くとその丸はすぐに、地と線は薄く現れる。
export function TasteMark({ value, tinted = false, landing }: {
  value: TasteValue | null; tinted?: boolean; landing?: { ref: Ref<HostInstance>; waiting: boolean };
}) {
  const { colors, opacity, tasteMark: { side, centers, disc } } = useTheme();
  const cell = value && tasteCell(value);
  const plate = <MarkPlate empty={cell === null} tinted={tinted} />;
  return (
    <View accessibilityElementsHidden style={{ width: side, height: side }}>
      {landing ? <Fade style={StyleSheet.absoluteFill}>{!landing.waiting && plate}</Fade> : plate}
      {cell && (
        <View style={[StyleSheet.absoluteFill, { opacity: landing?.waiting ? opacity.hidden : opacity.resting }]}>
          <Disc ref={landing?.ref} x={centers[cell.column]} y={centers[cell.row]} size={disc} color={colors.accent} />
        </View>
      )}
    </View>
  );
}
