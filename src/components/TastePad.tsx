import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Animated, PanResponder, ScrollView, StyleSheet, View, useWindowDimensions, type GestureResponderEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { describeTaste, nearestAngle, sameTaste, spokenTasteState, tasteAfterRelease, tasteAfterTap, tasteCenter, tasteFromCell, tasteFromPoint, tastePolar, TASTE_GRID_SIZE, type TasteValue } from './taste';

type TastePadProps = {
  // label は図のまとまりの読み上げの名前。value は図でいま選んでいる味わい、saved は保存済みの味わい。
  label: string;
  value: TasteValue | null;
  saved: TasteValue | null;
  onChange: (value: TasteValue | null) => void;
  disabled?: boolean;
};

type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Polar = { length: number; angle: number };
type Spring = { stiffness: number; damping: number; mass: number };
type Motion = { follow: Spring; snap: Spring; dragStart: number; turnLimit: number };
// 図の外から渡すもの。plot は図の面、radius は頭の半径。still は「視差効果を減らす」の設定で、動きを省いて結果の形だけを出す。
type BlobInput = {
  plot: { current: { getBoundingClientRect: () => { left: number; top: number } } | null };
  size: Size | null;
  disabled: boolean;
  still: boolean;
  onChange: (value: TasteValue | null) => void;
  radius: number;
  motion: Motion;
};
// 押している間の指。origin は図の左上の画面上の位置、start・point は図の中の押した位置といまの指の位置、
// from は押す前の選択、cell は指がいまある区画。
type Drag = { origin: Point; start: Point; point: Point; from: TasteValue | null; cell: TasteValue };

const indices = Array.from({ length: TASTE_GRID_SIZE }, (_, index) => index);

function selectionHaptic() {
  Haptics.selectionAsync().catch((cause: unknown) => console.error('触覚の反応を返せませんでした。', cause));
}

const spring = (node: Animated.Value, toValue: number, config: Spring, overshootClamping = false) =>
  Animated.spring(node, { toValue, ...config, overshootClamping, useNativeDriver: true });

// 味わいの塊。図の中心を付け根に、頭が中心から伸びる。形は中心から見た頭の距離（length）と向き（angle）だけで決まり、
// 中心から頭まで並べた丸を、中心を軸に angle だけ回した層に重ねて 1 つの形に見せる（描くのは BlobShape）。
// presence は塊の有無（0 で見えず、1 で見える）。
// 押すと頭が押した位置へ伸び、引きずると指を追い、区画を移るたびに触覚を返す。離すと選んだ位置の中心へ吸い付いて少し揺れ、
// いま選んでいる位置をタップしたときは中央へ縮んで消える。選択の決まりは tasteAfterRelease。value に合わせて置き直すのは、指が離れているときだけ。
class Blob {
  readonly length = new Animated.Value(0);
  readonly angle = new Animated.Value(0);
  readonly presence = new Animated.Value(0);
  // target は選んでいる位置（null は未選択）、aim は頭が向かっている先、placed は置いたときの図の大きさ。
  private target: TasteValue | null = null;
  private aim: Polar = { length: 0, angle: 0 };
  private placed: Size | null = null;
  private drag: Drag | null = null;
  private input: BlobInput | null = null;
  // 縮んでから伸び直す動きの途中で、ほかの動きが始まったら伸び直さないための番号。
  private run = 0;

  readonly responder = PanResponder.create({
    onStartShouldSetPanResponder: () => this.claimable(),
    onMoveShouldSetPanResponder: () => this.claimable(),
    // 図に触れている間は、ほかの部品に指を渡さない。
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => this.grant(event),
    onPanResponderMove: (event) => this.move(event),
    onPanResponderRelease: (event) => this.settle(event),
    onPanResponderTerminate: () => this.settle(null),
  });

  update(input: BlobInput) {
    this.input = input;
  }

  // value に塊を合わせる。図が置かれたときと大きさが変わったときは、動かさずに置く。
  place(value: TasteValue | null) {
    const input = this.input;
    if (input === null || input.size === null || this.drag !== null) return;
    const { size } = input;
    if (this.placed === size && sameTaste(this.target, value)) return;
    const instant = this.placed !== size;
    this.target = value;
    this.placed = size;
    if (value === null) this.hide(instant);
    else this.reach(this.polarOf(tasteCenter(value, size.width, size.height), size), instant ? null : input.motion.snap);
  }

  private claimable() {
    return this.input !== null && !this.input.disabled && this.input.size !== null;
  }

  private polarOf(point: Point, size: Size): Polar {
    return tastePolar(point.x, point.y, size.width, size.height);
  }

  private set(node: Animated.Value, toValue: number, config: Spring | null, overshootClamping = false) {
    if (config === null || this.input?.still) node.setValue(toValue);
    else spring(node, toValue, config, overshootClamping).start();
  }

  // 頭を to へ向かわせる。config が null なら動かさずに置く。見えていない・伸びていない塊は向きをそのまま変えて伸ばし、
  // 伸びた塊の向きを turnLimit より大きく変えるときは、いったん中央へ縮んでから伸び直す。follow は指を追う間で、縮まずに回す。
  private reach(to: Polar, config: Spring | null, follow = false) {
    const input = this.input;
    if (input === null) return;
    this.run += 1;
    const run = this.run;
    const angle = nearestAngle(this.aim.angle, to.angle);
    const turnLimit = (input.motion.turnLimit * Math.PI) / 180;
    this.set(this.presence, 1, config, true);
    if (config === null || input.still || this.aim.length === 0) {
      this.angle.setValue(angle);
      this.set(this.length, to.length, config);
    } else if (!follow && Math.abs(angle - this.aim.angle) > turnLimit) {
      const spec = config;
      spring(this.length, 0, input.motion.follow, true).start(({ finished }) => {
        if (!finished || run !== this.run) return;
        this.angle.setValue(angle);
        spring(this.length, to.length, spec).start();
      });
    } else {
      spring(this.angle, angle, config).start();
      spring(this.length, to.length, config).start();
    }
    this.aim = { length: to.length, angle };
  }

  // 塊を中央へ縮めて消す。
  private hide(instant: boolean) {
    const input = this.input;
    if (input === null) return;
    this.run += 1;
    const config = instant ? null : input.motion.snap;
    this.set(this.length, 0, config, true);
    this.set(this.presence, 0, config, true);
    this.aim = { length: 0, angle: this.aim.angle };
  }

  private pointOf(event: GestureResponderEvent, origin: Point, size: Size, radius: number): Point {
    const clamp = (offset: number, length: number) => Math.min(length - radius, Math.max(radius, offset));
    return { x: clamp(event.nativeEvent.pageX - origin.x, size.width), y: clamp(event.nativeEvent.pageY - origin.y, size.height) };
  }

  // 指のある区画が変わったら触覚を返す。動きを省くときは、頭を指の区画の中心に置く。
  private enter(drag: Drag, size: Size) {
    const cell = tasteFromPoint(drag.point.x, drag.point.y, size.width, size.height);
    if (sameTaste(cell, drag.cell)) return;
    drag.cell = cell;
    selectionHaptic();
    if (this.input?.still) this.reach(this.polarOf(tasteCenter(cell, size.width, size.height), size), null);
  }

  // 押すと、頭が押した位置へ伸びる（動きを省くときは、押した区画の中心に置く）。
  private grant(event: GestureResponderEvent) {
    const input = this.input;
    const element = input?.plot.current;
    if (!input || !input.size || !element) return;
    const { size } = input;
    const rect = element.getBoundingClientRect();
    const origin = { x: rect.left, y: rect.top };
    const point = this.pointOf(event, origin, size, input.radius);
    const pressed = tasteFromPoint(point.x, point.y, size.width, size.height);
    this.drag = { origin, start: point, point, from: this.target, cell: pressed };
    if (!sameTaste(pressed, this.target)) selectionHaptic();
    this.reach(this.polarOf(input.still ? tasteCenter(pressed, size.width, size.height) : point, size), input.motion.snap);
  }

  private move(event: GestureResponderEvent) {
    const input = this.input;
    const drag = this.drag;
    if (!input || !input.size || !drag) return;
    drag.point = this.pointOf(event, drag.origin, input.size, input.radius);
    this.enter(drag, input.size);
    if (!input.still) this.reach(this.polarOf(drag.point, input.size), input.motion.follow, true);
  }

  // 離したときは tasteAfterRelease の選択へ吸い付くか、中央へ縮む。ほかの操作に指を取られたとき（release が null）は、押す前の形へ戻り、選択は変えない。
  private settle(release: GestureResponderEvent | null) {
    const input = this.input;
    const drag = this.drag;
    if (!input || !input.size || !drag) return;
    this.drag = null;
    const { size } = input;
    // 速くはじいた指は move が届く前に離れることがあるので、離した位置で決める。
    if (release !== null) drag.point = this.pointOf(release, drag.origin, size, input.radius);
    const taste = release === null
      ? drag.from
      : tasteAfterRelease({ from: drag.from, start: drag.start, end: drag.point, dragStart: input.motion.dragStart, width: size.width, height: size.height });
    this.target = taste;
    this.placed = size;
    if (taste === null) this.hide(false);
    else this.reach(this.polarOf(tasteCenter(taste, size.width, size.height), size), input.motion.snap);
    if (!sameTaste(taste, drag.from)) input.onChange(taste);
  }
}

// 「視差効果を減らす」の設定。
function useReduceMotion() {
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

function useBlob({ value, disabled, onChange }: { value: TasteValue | null; disabled: boolean; onChange: (value: TasteValue | null) => void }) {
  const theme = useTheme();
  const still = useReduceMotion();
  const plot = useRef<ComponentRef<typeof View>>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [blob] = useState(() => new Blob());
  const { motion } = theme;
  const radius = theme.size.tasteMark / 2;
  useEffect(() => {
    blob.update({
      plot, size, disabled, still, onChange, radius,
      motion: { follow: motion.tasteFollow, snap: motion.tasteSnap, dragStart: motion.tasteDragStart, turnLimit: motion.tasteTurnLimit },
    });
  }, [blob, size, disabled, still, onChange, radius, motion]);
  useEffect(() => { blob.place(value); }, [blob, value, size]);
  // 図の枠の大きさは、描くたびに枠から直接読む（配置が済んだ直後に同期で読める）。大きさの知らせ（onLayout）は、図を描き直さずに枠だけが変わったときに使う。
  // 枠に大きさがないのは起きてはならない状態なので、図を描かずに誤りとして出す。
  const frame = useRef<ComponentRef<typeof View>>(null);
  const measure = useCallback(({ width, height }: Size) => {
    if (!(width > 0 && height > 0)) {
      console.error('味わいの図の枠に大きさがありません。', { width, height });
      return;
    }
    setSize((current) => current?.width === width && current.height === height ? current : { width, height });
  }, []);
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) throw new Error('味わいの図の枠が置かれていません。');
    measure(element.getBoundingClientRect());
  });
  const onLayout = ({ nativeEvent: { layout } }: { nativeEvent: { layout: Size } }) => measure(layout);
  return { frame, plot, size, onLayout, blob };
}

// 塊の形。中心に置いた大きさのない層を angle だけ回し、その中の右向きの直線の上に、中心（付け根）から頭まで tasteBeads 個の間を空けて丸を並べる。
// 丸は隣と大きく重なる同じ色の丸なので、付け根から頭までが切れ目のない 1 つの形に見える。頭の丸はいつも tasteMark の大きさで、
// 伸びるほど付け根は tasteRoot まで、中ほどは tasteNeck まで細り、くびれた形になる。伸びていないときは、すべての丸が中心に重なった 1 つの丸になる。
function BlobShape({ blob, size, color }: { blob: Blob; size: Size; color: string }) {
  const theme = useTheme();
  const { tasteMark: mark, tasteRoot: root, tasteNeck: neck, tasteReach: reach, tasteBeads: beads } = theme.size;
  const [shape] = useState(() => {
    // 伸びきったときの、付け根から t（0〜1）の位置の太さ。付け根から頭へ太さを移しつつ、中ほどを細らせる。
    const waist = (root + mark) / 2 - neck;
    const width = (t: number) => root + (mark - root) * t - waist * Math.sin(Math.PI * t);
    return {
      layer: [
        { rotate: blob.angle.interpolate({ inputRange: [0, Math.PI], outputRange: ['0deg', '180deg'] }) },
        { scale: blob.presence },
      ],
      beads: Array.from({ length: beads + 1 }, (_, index) => {
        const t = index / beads;
        return [
          { translateX: Animated.multiply(blob.length, t) },
          { scale: blob.length.interpolate({ inputRange: [0, reach], outputRange: [1, width(t) / mark], extrapolate: 'clamp' }) },
        ];
      }),
    };
  });
  const disc = { position: 'absolute', left: -mark / 2, top: -mark / 2, width: mark, height: mark, borderRadius: theme.radius.full, backgroundColor: color } as const;
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', left: size.width / 2, top: size.height / 2, width: 0, height: 0, transform: shape.layer }}
    >
      {shape.beads.map((transform, index) => <Animated.View key={index} style={[disc, { transform }]} />)}
    </Animated.View>
  );
}

// 味わいの図。縦が濃さ（上が濃い）、横が味の偏り（左が酸味、右が苦味）。
// 十字の線が軸、9 つの点が位置、中央の輪が「ちょうどいい」。選んだ位置は、中央から伸びた塊の頭で示す（中央を選ぶと伸びない丸）。
// 押すか引きずって離すと両軸が決まり、選んでいる位置をもう一度押すと未選択に戻る。
// 選んだ位置は呼び出し元に渡すだけで、保存は呼び出し元が行う。選んだ位置の言葉は画面に出さず、まとまりの読み上げの値で伝える。
// まとまりの読み上げの要素は 9 つの位置の親にせず、図に重ねた兄弟の要素にする（親にすると 9 つの位置が読み上げから隠れる）。
export function TastePad({ label, value, saved, onChange, disabled = false }: TastePadProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  const { frame, plot: plotRef, size, onLayout, blob } = useBlob({ value, disabled, onChange });
  const hold = useRef<ScrollViewInstance>(null);
  const holdOffset = theme.size.tasteHold;
  const rest = () => hold.current?.scrollTo({ x: holdOffset, y: holdOffset, animated: false });
  // 戻したこと自体もスクロールの終わりとして届くので、元の位置にあるときは戻さない。
  const restIfMoved = ({ nativeEvent: { contentOffset } }: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (contentOffset.x !== holdOffset || contentOffset.y !== holdOffset) rest();
  };
  const axis = (text: string) => <AppText variant="overline" tone="textMuted" style={{ textAlign: 'center' }}>{text}</AppText>;
  const line = { position: 'absolute', backgroundColor: theme.colors.divider } as const;
  // 図は、四辺に遊び（tasteHold）を持つ縦横のスクロールの中に置く。図に触れた指は、どの向きに動かしてもまずこのスクロールが取るので、
  // 本文の縦のスクロールは始まらず、戻るスワイプ（横に動けるスクロールの中では、そのスクロールが指を取らなかったときだけ始まる）も始まらない。
  // 図の動きは PanResponder が受け取る。スクロールは遊びの中で最大 tasteHold だけ動き、置いたときと指を離したときに、図が枠にちょうど重なる位置へ戻す。
  const plotArea = size && (
    <ScrollView
      ref={hold}
      style={StyleSheet.absoluteFill}
      contentContainerStyle={{ width: size.width + 2 * holdOffset, height: size.height + 2 * holdOffset, padding: holdOffset }}
      bounces={false}
      scrollsToTop={false}
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      disableScrollViewPanResponder
      onContentSizeChange={rest}
      onScrollEndDrag={restIfMoved}
      onMomentumScrollEnd={restIfMoved}
    >
      <View
        ref={plotRef}
        {...blob.responder.panHandlers}
        style={{ width: size.width, height: size.height, borderRadius: theme.radius.md, backgroundColor: theme.colors.surface }}
      >
        <View accessible={false} style={[line, { left: theme.space.lg, right: theme.space.lg, top: '50%', height: theme.borderWidth.regular }]} />
        <View accessible={false} style={[line, { top: theme.space.lg, bottom: theme.space.lg, left: '50%', width: theme.borderWidth.regular }]} />
        {indices.map((row) => (
          <View key={row} style={{ flex: 1, flexDirection: 'row' }}>
            {indices.map((column) => {
              const taste = tasteFromCell(row, column);
              const center = taste.strength === 0 && taste.bias === 0;
              const selected = sameTaste(value, taste);
              const point = center
                ? { width: theme.size.tasteRing, height: theme.size.tasteRing, borderWidth: theme.borderWidth.regular, borderColor: theme.colors.border, backgroundColor: theme.colors.surface }
                : { width: theme.size.tasteDot, height: theme.size.tasteDot, backgroundColor: theme.colors.border };
              return (
                <View
                  key={column}
                  accessible
                  accessibilityRole="button"
                  accessibilityLanguage="ja-JP"
                  accessibilityLabel={describeTaste(taste)}
                  accessibilityHint={selected ? 'もう一度押すと未記録に戻します' : undefined}
                  accessibilityState={{ selected, disabled }}
                  onAccessibilityTap={() => { if (!disabled) onChange(tasteAfterTap(value, taste)); }}
                  style={{ flex: 1, minWidth: theme.size.tasteCell, minHeight: theme.size.tasteCell, alignItems: 'center', justifyContent: 'center' }}
                >
                  <View style={[{ borderRadius: theme.radius.full }, point]} />
                </View>
              );
            })}
          </View>
        ))}
        <BlobShape blob={blob} size={size} color={disabled ? theme.colors.disabledText : theme.colors.primary} />
      </View>
    </ScrollView>
  );
  const plot = <View ref={frame} onLayout={onLayout} style={{ flex: 1, maxWidth: theme.size.tastePad, aspectRatio: 1 }}>{plotArea}</View>;
  return (
    <View>
      <View
        accessible
        accessibilityRole="text"
        accessibilityLanguage="ja-JP"
        accessibilityLabel={label}
        accessibilityValue={{ text: spokenTasteState(saved, value) }}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      />
      <View style={{ alignItems: 'center', gap: theme.space.sm }}>
        {axis('濃い')}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch', gap: theme.space.sm }}>
          {!stacked && axis('酸味')}
          {plot}
          {!stacked && axis('苦味')}
        </View>
        {axis('薄い')}
        {stacked && (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', gap: theme.space.sm }}>
            {axis('← 酸味')}
            {axis('苦味 →')}
          </View>
        )}
      </View>
    </View>
  );
}

// 一覧で使う小さな味わいの図。選んだ位置の点だけを強調色にし、未記録は 9 つの点がすべて薄い色の図になる。読み上げは置かれた場所のラベルが担う。
export function TasteGlyph({ value }: { value: TasteValue | null }) {
  const theme = useTheme();
  const dot = { width: theme.size.glyphDot, height: theme.size.glyphDot, borderRadius: theme.radius.full };
  return (
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ gap: theme.space.xs, padding: theme.space.sm }}>
      {indices.map((row) => (
        <View key={row} style={{ flexDirection: 'row', gap: theme.space.xs }}>
          {indices.map((column) => {
            const selected = sameTaste(value, tasteFromCell(row, column));
            return <View key={column} style={[dot, { backgroundColor: selected ? theme.colors.accent : theme.colors.faint }]} />;
          })}
        </View>
      ))}
    </View>
  );
}
