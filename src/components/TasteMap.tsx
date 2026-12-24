import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { Animated, PixelRatio, Pressable, StyleSheet, View, useWindowDimensions, type HostInstance } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { TasteCount } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Appear, Fade, useReduceMotion } from './Fade';
import { haptic } from './haptic';
import { Icon } from './Icon';
import { describeHistory, describeTaste, historySize, sameTaste, tasteCell, tasteCount, tasteFromCell, tastePlane, TASTE_INDICES, type TasteValue } from './taste';

type Taster = { name: string; taste: TasteValue | null };

type TasteMapProps = {
  // people は飲んだ人全員（名前の列の順）、selected はそのうち味わいを選んでいる人の番号。
  people: readonly Taster[];
  selected: number;
  onChange: (taste: TasteValue | null) => void;
  // disabled は書き換えられない間（保存中など）。見た目を変えずに、押しても受けない。
  disabled?: boolean;
  // bead は、先頭の人（自分）の味わいの丸の、位置と大きさを測るための枠。未記録なら置かない。
  bead?: Ref<HostInstance>;
};

const CENTER: TasteValue = { strength: 0, bias: 0 };
const cells = TASTE_INDICES.flatMap((row) => TASTE_INDICES.map((column) => ({ key: `${row}-${column}`, row, column, taste: tasteFromCell(row, column) })));
const AnimatedText = Animated.createAnimatedComponent(AppText);

// motion は、ばねか、一定の時間（ミリ秒）。still は「視差効果を減らす」の設定で、動かさずに切り替える。
// from は出始めの値。文字の色はネイティブの駆動で動かせないので、useNativeDriver を切る。
type Spring = { stiffness: number; damping: number; mass: number };
type Moving = { motion: Spring | number; still: boolean; from?: number; useNativeDriver?: boolean };

// target へ動く値。ばねで 0 へ縮むときは、行き過ぎずに止まる。
// still では、行き先に置いた値を描き直しと同時に渡し、すべてを同じコマで切り替える（1 つずつ書き換えると、途中の並びが一瞬見える）。
function useMoving(target: number, { motion, still, from = target, useNativeDriver = true }: Moving): Animated.Value {
  const [value] = useState(() => new Animated.Value(from));
  const settled = useMemo(() => new Animated.Value(target), [target]);
  const heading = useRef(from);
  useEffect(() => {
    if (heading.current === target) return;
    heading.current = target;
    if (still) value.setValue(target);
    else if (typeof motion === 'number') Animated.timing(value, { toValue: target, duration: motion, useNativeDriver }).start();
    else Animated.spring(value, { toValue: target, ...motion, overshootClamping: target === 0, useNativeDriver }).start();
  }, [value, target, motion, still, useNativeDriver]);
  return still ? settled : value;
}

// 味わいの丸の中心。置いてある丸は新しい場所へ滑り、置いていなかった丸はその場所から始める。null（置いていない）のあいだは動かない。
function useSpot(x: number | null, y: number | null, still: boolean) {
  const { tasteSpring } = useTheme().motion;
  const [spot] = useState(() => new Animated.ValueXY({ x: x ?? 0, y: y ?? 0 }));
  const settled = useMemo(() => new Animated.ValueXY({ x: x ?? 0, y: y ?? 0 }), [x, y]);
  const placed = useRef(x !== null);
  useEffect(() => {
    const slides = placed.current && !still;
    placed.current = x !== null;
    if (x === null || y === null) return;
    if (slides) Animated.spring(spot, { toValue: { x, y }, ...tasteSpring, useNativeDriver: true }).start();
    else spot.setValue({ x, y });
  }, [spot, x, y, still, tasteSpring]);
  return still ? settled : spot;
}

// 中心を (x, y) に置いた、一辺 size の枠。中身は枠の真ん中に置く。
function At({ x, y, size, front = 0, children }: { x: Animated.Value | number; y: Animated.Value | number; size: number; front?: number; children: ReactNode }) {
  return (
    <Animated.View pointerEvents="none" style={{
      width: size, height: size, position: 'absolute', left: -size / 2, top: -size / 2, alignItems: 'center', justifyContent: 'center', zIndex: front,
      transform: [{ translateX: x }, { translateY: y }],
    }}>
      {children}
    </Animated.View>
  );
}

// 中心を (x, y) に置いた、動かない丸。color がなければ見えず、位置と大きさを測るためだけに置く。
function Disc({ ref, x, y, size, color }: { ref?: Ref<HostInstance>; x: number; y: number; size: number; color?: string }) {
  return <View ref={ref} style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

// 中心を (x, y) に置いた、大きさの変わる丸。largest の大きさで描き、縮めて size にする。from があれば、その大きさから size になる。
function Bead({ x, y, size, from = size, largest, color, still }: { x: number; y: number; size: number; from?: number; largest: number; color: string; still: boolean }) {
  const { tasteSpring, tastePop } = useTheme().motion;
  const scale = useMoving(size / largest, { motion: size === 0 ? tasteSpring : tastePop, still, from: from / largest });
  return (
    <Animated.View style={{
      position: 'absolute', left: x - largest / 2, top: y - largest / 2, width: largest, height: largest, borderRadius: largest / 2, backgroundColor: color, transform: [{ scale }],
    }} />
  );
}

// 真ん中で交わる 2 本の両端矢印。一辺 side の正方形の真ん中に置く。half は矢印の半分の長さ、head は先の長さ、line は線の太さ。
function Axes({ side, half, arrow: { line, head }, color }: { side: number; half: number; arrow: { line: number; head: number }; color: string }) {
  const stroke = { position: 'absolute', height: line, borderRadius: line / 2, backgroundColor: color } as const;
  const thickness = 2 * head + line;
  // 先の片側の線。矢印の端から、45 度に head だけ戻る。
  const edge = head * Math.SQRT2 + line;
  const inset = (head + line - edge) / 2;
  return ['0deg', '90deg'].map((rotate) => (
    <View key={rotate} style={{ position: 'absolute', left: side / 2 - half, top: (side - thickness) / 2, width: 2 * half, height: thickness, transform: [{ rotate }] }}>
      <View style={[stroke, { left: 0, right: 0, top: head }]} />
      {([['left', 'top', '-45deg'], ['left', 'bottom', '45deg'], ['right', 'top', '45deg'], ['right', 'bottom', '-45deg']] as const).map(([end, across, angle]) => (
        <View key={end + across} style={[stroke, { width: edge, [end]: inset, [across]: head / 2, transform: [{ rotate: angle }] }]} />
      ))}
    </View>
  ));
}

// 軸の言葉。選んだ側の言葉だけが濃くなる。
function AxisWord({ word, hot, still }: { word: string; hot: boolean; still: boolean }) {
  const { colors, motion, tasteMap } = useTheme();
  const tone = useMoving(hot ? 1 : 0, { motion: motion.tasteWord, still, useNativeDriver: false });
  const color = tone.interpolate({ inputRange: [0, 1], outputRange: [colors.textMuted, colors.text] });
  return <AnimatedText variant="overline" maxScale={tasteMap.word.scale} style={{ color }}>{word}</AnimatedText>;
}

type PlaneSpace = Pick<ReturnType<typeof tastePlane>, 'disc' | 'centers' | 'edges'> & { corner: { x: number; y: number } };

// 味わいの平面。2 本の両端矢印と、その先の軸の言葉を描く。size があれば一辺をその長さにして左右の中央に置き、画面に入らなければ縮める。なければ幅いっぱいにする。
// 正方形の中に描き、上下の余り（言葉の幅と高さの差）は負の余白で消す。chosen は選んでいる味わいで、その側の言葉を濃くする。
// 中身には、正方形の左上を基準にした、丸の直径 disc、3 つの行（か列）の中心 centers、押せる範囲の境目 edges、左下の角の、言葉とそろう位置 corner を渡す。
function Plane({ size, chosen = null, children }: { size?: number; chosen?: TasteValue | null; children: (plane: PlaneSpace) => ReactNode }) {
  const { colors, tasteMap, typography } = useTheme();
  const still = useReduceMotion();
  const { fontScale } = useWindowDimensions();
  const scale = Math.min(fontScale, tasteMap.word.scale);
  const word = { ...tasteMap.word, width: tasteMap.word.width * scale, height: typography.overline.lineHeight * scale };
  // はじめは配置が済んだ直後に枠から読み、大きさが変わったときは知らせで受け取る。
  const [side, setSide] = useState<number | null>(null);
  const measure = useCallback((frame: HostInstance | null) => { if (frame) setSide(frame.getBoundingClientRect().width); }, []);
  const plane = side === null ? null : { side, ...tastePlane({ ...tasteMap, word }, side) };
  return (
    <View ref={measure} onLayout={({ nativeEvent: { layout } }) => setSide(layout.width)}
      style={{ width: size, maxWidth: '100%', aspectRatio: 1, alignSelf: size === undefined ? undefined : 'center', marginVertical: word.height - word.width }}>
      {plane && (
        <>
          <Axes side={plane.side} half={plane.half} arrow={tasteMap.arrow} color={colors.tickMajor} />
          {([['濃い', 0, -1], ['薄い', 0, 1], ['酸味', -1, 0], ['苦味', 1, 0]] as const).map(([name, x, y]) => (
            <At key={name} x={plane.side / 2 + x * plane.words.x} y={plane.side / 2 + y * plane.words.y} size={2 * word.width}>
              <AxisWord word={name} still={still} hot={chosen !== null && (x === 0 ? chosen.strength === -y : chosen.bias === x)} />
            </At>
          ))}
          {children({
            ...plane, corner: { x: plane.side / 2 - plane.words.x, y: plane.side / 2 + plane.words.y },
            centers: plane.centers.map((center) => PixelRatio.roundToNearestPixel(center)),
            // 円の端が画素の途中に来ると平らに見えるので、直径を画素の偶数倍にそろえる。
            disc: 2 * PixelRatio.roundToNearestPixel(plane.disc / 2),
          })}
        </>
      )}
    </View>
  );
}

// 1 人の味わいの丸と、その上の名前の札（tag が false なら出さない）。taste の場所に弾んで現れ、別の場所へは滑って移り、未記録になるとその場で縮んで消える。
// 選んでいる人（selected）の丸だけが濃く、人を替えると弾む。shift は、同じ場所の札どうしが重ならないように上下へずらす長さ。
function Cup({ name, taste, plane: { centers, disc }, shift, tag, selected, touched, still }: Taster & {
  plane: PlaneSpace; shift: number; tag: boolean; selected: boolean; touched: boolean; still: boolean;
}) {
  const { colors, motion, radius, tasteMap } = useTheme();
  const cell = taste && tasteCell(taste);
  const { x, y } = useSpot(cell && centers[cell.column], cell && centers[cell.row], still);
  const size = taste === null ? 0 : touched ? 1 + tasteMap.touch / disc : 1;
  const scale = useMoving(size, { motion: size === 0 ? motion.tasteSpring : motion.tastePop, still });
  const tone = useMoving(selected ? 1 : 0, { motion: motion.tasteWord, still });
  const swell = useMoving(selected ? 1 : motion.appearFrom, { motion: motion.tastePop, still });
  const down = useMoving(shift, { motion: motion.tasteSpring, still });
  const round = { width: disc, height: disc, borderRadius: disc / 2 };
  return (
    <>
      <At x={x} y={y} size={disc} front={selected ? 1 : 0}>
        <Animated.View style={{ ...round, backgroundColor: colors.accentFaint, transform: [{ scale }] }}>
          <Animated.View style={{ ...round, backgroundColor: colors.accent, opacity: tone, transform: [{ scale: swell }] }} />
        </Animated.View>
      </At>
      <At x={x} y={y} size={disc} front={selected ? 3 : 2}>
        <Animated.View style={{ maxWidth: '100%', transform: [{ translateY: down }, { scale }] }}>
          {tag && (
            <Appear style={{
              paddingHorizontal: tasteMap.tag.paddingHorizontal, paddingVertical: tasteMap.tag.paddingVertical, borderRadius: radius.full,
              backgroundColor: selected ? colors.primary : colors.surface,
            }}>
              <AppText variant="overline" tone={selected ? 'onPrimary' : 'text'} maxScale={tasteMap.tag.scale} numberOfLines={1}>{name}</AppText>
            </Appear>
          )}
        </Animated.View>
      </At>
    </>
  );
}

// 味わいの図。縦が濃さ（上が濃い）、横が味の偏り（左が酸味）の平面で、9 か所のどこかを押すと selected の人の味わいが決まり、そこに丸が 1 つ置かれる。
// 丸のない場所は、灰色の小さな丸で示す。飲んだ人が 2 人以上いれば、全員の丸に名前の札を付ける。
// 選んだ味わいは呼び出し元に渡すだけで、保存は呼び出し元が行う。
export function TasteMap(props: TasteMapProps) {
  return <Plane chosen={props.people[props.selected].taste}>{(plane) => <Cups {...props} plane={plane} />}</Plane>;
}

// 平面の上の丸と、押せる範囲、味わいを消す印。押せる範囲は、丸の上に敷いて動かさない。
function Cups({ people, selected, onChange, disabled = false, bead, plane }: TasteMapProps & { plane: PlaneSpace }) {
  const theme = useTheme();
  const { centers, edges, disc, corner } = plane;
  const { place, touch, tag } = theme.tasteMap;
  const { fontScale } = useWindowDimensions();
  const still = useReduceMotion();
  const [touched, setTouched] = useState<TasteValue | null>(null);
  const value = people[selected].taste;
  const own = people[0].taste && tasteCell(people[0].taste);
  const drinkers = (taste: TasteValue) => people.filter((person) => sameTaste(person.taste, taste));
  const tagPitch = theme.typography.overline.lineHeight * Math.min(fontScale, tag.scale) + 2 * tag.paddingVertical + tag.gap;
  const shift = (person: Taster) => {
    const mates = person.taste === null ? [person] : drinkers(person.taste);
    return (mates.indexOf(person) - (mates.length - 1) / 2) * tagPitch;
  };
  const choose = (taste: TasteValue) => {
    if (sameTaste(value, taste)) return;
    haptic(sameTaste(taste, CENTER) ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    onChange(taste);
  };
  return (
    <>
      <View pointerEvents="none" accessibilityElementsHidden style={[StyleSheet.absoluteFill, { zIndex: 0 }]}>
        {cells.map(({ key, row, column, taste }) => (
          <Bead key={key} x={centers[column]} y={centers[row]} size={drinkers(taste).length > 0 ? 0 : place + (sameTaste(touched, taste) ? touch : 0)}
            largest={place + touch} color={theme.colors.faint} still={still} />
        ))}
        {people.map((person, index) => (
          <Cup key={person.name} {...person} plane={plane} shift={shift(person)} tag={people.length > 1} selected={index === selected}
            touched={index !== selected && touched !== null && sameTaste(touched, person.taste)} still={still} />
        ))}
        {own && <Disc ref={bead} x={centers[own.column]} y={centers[own.row]} size={disc} />}
      </View>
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
          // 続けて別の場所に触れると、前の場所から離れた知らせが後に届く。
          onPressOut={() => setTouched((current) => (sameTaste(current, taste) ? null : current))}
          onPress={() => choose(taste)}
          style={{ position: 'absolute', left: edges[column], top: edges[row], width: edges[column + 1] - edges[column], height: edges[row + 1] - edges[row] }}
        />
      ))}
      <Fade style={{ position: 'absolute', left: corner.x - theme.size.touch / 2, top: corner.y - theme.size.touch / 2 }}>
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

// これまでの味わい。味わいの図と同じ平面に、選んだ回数が多いほど大きい丸を置き、選んだことのない場所は灰色の点にする。
// 開いたときに点からふくらむ。読むだけで、全体を 1 つの要素として読み上げる。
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

// 一覧に添える、これまでの味わいの小さな印。選んだことのある場所だけに、回数が多いほど大きい丸を置く。読み上げは置かれた場所の値が担う。
export function TasteHistoryMark({ counts }: { counts: readonly TasteCount[] }) {
  const { colors, tasteMark: { side, half, arrow, centers, history } } = useTheme();
  return (
    <View accessibilityElementsHidden style={{ width: side, height: side }}>
      <Axes side={side} half={half} arrow={arrow} color={counts.length > 0 ? colors.tickMajor : colors.faint} />
      {cells.filter(({ taste }) => tasteCount(counts, taste) > 0).map(({ key, row, column, taste }) => (
        <Disc key={key} x={centers[column]} y={centers[row]} size={historySize(history, counts, taste)} color={colors.accent} />
      ))}
    </View>
  );
}

// 一覧などに添える、味わいの図を縮めた小さな印。未記録では、丸を置かずに矢印を薄くする。読み上げは置かれた場所のラベルが担う。
// tinted は提案を反映するボタンの中の印で、矢印をそのボタンに合わせた色にする。
// landing は、味わいの丸がほかの画面から飛んでくる印。ref は着地する丸で、waiting のあいだは場所だけを空け、着くとその丸はすぐに、矢印は薄く現れる。
export function TasteMark({ value, tinted = false, landing }: {
  value: TasteValue | null; tinted?: boolean; landing?: { ref: Ref<HostInstance>; waiting: boolean };
}) {
  const { colors, opacity, tasteMark: { side, half, arrow, centers, disc } } = useTheme();
  const cell = value && tasteCell(value);
  const axes = <Axes side={side} half={half} arrow={arrow} color={tinted ? colors.accentFaint : cell ? colors.tickMajor : colors.faint} />;
  return (
    <View accessibilityElementsHidden style={{ width: side, height: side }}>
      {landing ? <Fade style={StyleSheet.absoluteFill}>{!landing.waiting && axes}</Fade> : axes}
      {cell && (
        <View style={{ opacity: landing?.waiting ? opacity.hidden : opacity.resting }}>
          <Disc ref={landing?.ref} x={centers[cell.column]} y={centers[cell.row]} size={disc} color={colors.accent} />
        </View>
      )}
    </View>
  );
}
