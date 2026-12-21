import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Animated, PanResponder, ScrollView, StyleSheet, View, useWindowDimensions, type GestureResponderEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { IconButton } from './Icon';
import { describeTaste, sameTaste, spokenTasteState, tasteCenter, tasteFromCell, tasteFromPoint, TASTE_GRID_SIZE, type TasteValue } from './taste';

type TastePadProps = {
  // label は図のまとまりの読み上げの名前。value は図でいま選んでいる味わい、saved は保存済みの味わい。
  label: string;
  value: TasteValue | null;
  saved: TasteValue | null;
  onChange: (value: TasteValue | null) => void;
  disabled?: boolean;
  // clearable は位置を選んでいるとき、未記録に戻すボタンを出す。
  clearable?: boolean;
};

type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Spring = { stiffness: number; damping: number; mass: number };
type Motion = { catchUp: Spring; snap: Spring; press: number; stretch: number; stretchMax: number; dragStart: number };
// 図の外から渡すもの。plot は図の面、radius は丸の半径。
type MarkInput = {
  plot: { current: { getBoundingClientRect: () => { left: number; top: number } } | null };
  size: Size | null;
  disabled: boolean;
  onChange: (value: TasteValue) => void;
  radius: number;
  motion: Motion;
};
// 押している間の指。origin は図の左上の画面上の位置、start・point は図の中の押した位置といまの指の位置、
// from は押す前の丸の位置、cell は指がいまある区画、following は指を動かし始めたか、onFinger は丸の位置を指の位置で直接与えているか。
type Drag = { origin: Point; start: Point; point: Point; from: TasteValue | null; cell: TasteValue | null; following: boolean; onFinger: boolean };

const indices = Array.from({ length: TASTE_GRID_SIZE }, (_, index) => index);

function selectionHaptic() {
  Haptics.selectionAsync().catch((cause: unknown) => console.error('触覚の反応を返せませんでした。', cause));
}

const spring = (node: Animated.Value | Animated.ValueXY, toValue: number | Point | Animated.ValueXY, config: Spring, overshootClamping = false) =>
  Animated.spring(node, { toValue, ...config, overshootClamping, useNativeDriver: true });

// 図の中の選んだ丸の動き。押すと押した位置へばねで移ってふくらみ、指を動かすと指の真下に付き、動く向きにわずかに伸び、区画を移るたびに触覚を返す。
// 離すといちばん近い位置へばねで吸い付き、1 回だけ行き過ぎて戻る。図の外の指には、丸は図の縁で止まる。
// 丸の位置は図の左上からの距離で、position と catchUp の和。引きずっている間は position に指の位置を直接入れ（ばねで追わせない）、
// 動かし始めた瞬間の丸と指の差を catchUp に入れて、ばねで 0 に戻す。これで、丸は飛ばずに指へ追いつき、そのあとは遅れない。
// value に合わせて置き直すのは、指が離れているときだけ。
class Mark {
  private readonly position = new Animated.ValueXY();
  private readonly catchUp = new Animated.ValueXY();
  // scale は 0 で見えず、1 が止まっているときの大きさ。stretch は動く向きの伸びで、直角の向きは同じ割合で縮む。
  private readonly scale = new Animated.Value(0);
  private readonly stretch = new Animated.Value(1);
  private readonly angle = new Animated.Value(0);
  readonly transform = [
    { translateX: Animated.add(this.position.x, this.catchUp.x) },
    { translateY: Animated.add(this.position.y, this.catchUp.y) },
    { scale: this.scale },
    { rotate: this.angle.interpolate({ inputRange: [-Math.PI, Math.PI], outputRange: ['-180deg', '180deg'] }) },
    { scaleX: this.stretch },
    { scaleY: Animated.divide(1, this.stretch) },
    { rotate: this.angle.interpolate({ inputRange: [-Math.PI, Math.PI], outputRange: ['180deg', '-180deg'] }) },
  ];
  // target は丸が向かっている（止まっている）位置で、null は丸がない。placed は丸を置いたときの図の大きさ。
  private target: TasteValue | null = null;
  private placed: Size | null = null;
  private drag: Drag | null = null;
  private input: MarkInput | null = null;

  readonly responder = PanResponder.create({
    onStartShouldSetPanResponder: () => this.claimable(),
    onMoveShouldSetPanResponder: () => this.claimable(),
    // 図に触れている間は、ほかの部品に指を渡さない。
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => this.grant(event),
    onPanResponderMove: (event, gesture) => this.move(event, gesture.vx, gesture.vy),
    onPanResponderRelease: (event) => this.settle(event),
    onPanResponderTerminate: () => this.settle(null),
  });

  update(input: MarkInput) {
    this.input = input;
  }

  // value に丸を合わせる。図が置かれたときと大きさが変わったときは、動かさずに置く。
  place(value: TasteValue | null) {
    const input = this.input;
    if (input === null || input.size === null || this.drag !== null) return;
    const { size, motion } = input;
    if (value === null) {
      if (this.target !== null) spring(this.scale, 0, motion.snap, true).start();
      this.target = null;
      this.placed = size;
      return;
    }
    if (this.placed === size && sameTaste(this.target, value)) return;
    const center = tasteCenter(value, size.width, size.height);
    if (this.placed !== size) {
      this.position.setValue(center);
      this.scale.setValue(1);
    } else if (this.target === null) {
      this.position.setValue(center);
      spring(this.scale, 1, motion.snap).start();
    } else {
      spring(this.position, center, motion.snap).start();
    }
    this.target = value;
    this.placed = size;
  }

  private claimable() {
    return this.input !== null && !this.input.disabled && this.input.size !== null;
  }

  private pointOf(event: GestureResponderEvent, origin: Point, size: Size, radius: number): Point {
    const clamp = (offset: number, length: number) => Math.min(length - radius, Math.max(radius, offset));
    return { x: clamp(event.nativeEvent.pageX - origin.x, size.width), y: clamp(event.nativeEvent.pageY - origin.y, size.height) };
  }

  private enter(drag: Drag, size: Size) {
    const cell = tasteFromPoint(drag.point.x, drag.point.y, size.width, size.height);
    if (sameTaste(cell, drag.cell)) return;
    drag.cell = cell;
    selectionHaptic();
  }

  private grant(event: GestureResponderEvent) {
    const input = this.input;
    const element = input?.plot.current;
    if (!input || !input.size || !element) return;
    const rect = element.getBoundingClientRect();
    const origin = { x: rect.left, y: rect.top };
    const point = this.pointOf(event, origin, input.size, input.radius);
    const drag: Drag = { origin, start: point, point, from: this.target, cell: this.target, following: false, onFinger: false };
    this.drag = drag;
    // 押した区画の中心へ、丸がなければその場に現れ、あれば今の位置からばねで移る。
    const pressed = tasteFromPoint(point.x, point.y, input.size.width, input.size.height);
    const center = tasteCenter(pressed, input.size.width, input.size.height);
    this.position.stopAnimation();
    if (this.target === null) this.position.setValue(center);
    else spring(this.position, center, input.motion.snap).start();
    this.target = pressed;
    spring(this.scale, input.motion.press, input.motion.snap).start();
    this.enter(drag, input.size);
  }

  private move(event: GestureResponderEvent, vx: number, vy: number) {
    const input = this.input;
    const drag = this.drag;
    if (!input || !input.size || !drag) return;
    drag.point = this.pointOf(event, drag.origin, input.size, input.radius);
    if (drag.onFinger) this.position.setValue(drag.point);
    else if (!drag.following && Math.hypot(drag.point.x - drag.start.x, drag.point.y - drag.start.y) >= input.motion.dragStart) {
      drag.following = true;
      this.takeFinger(drag, input.motion);
    }
    const speed = Math.hypot(vx, vy);
    if (drag.following && speed > 0) {
      this.angle.setValue(Math.atan2(vy, vx));
      this.stretch.setValue(1 + Math.min(speed * input.motion.stretch, input.motion.stretchMax));
      spring(this.stretch, 1, input.motion.snap).start();
    }
    if (drag.following) this.enter(drag, input.size);
  }

  // 指が動き始めたら、いまの丸の位置（ネイティブの値）を読んで、その差を catchUp に移し、position を指の位置にする。
  private takeFinger(drag: Drag, motion: Motion) {
    this.position.stopAnimation((mark) => {
      if (this.drag !== drag) return;
      this.catchUp.stopAnimation((offset) => {
        if (this.drag !== drag) return;
        this.catchUp.setValue({ x: mark.x + offset.x - drag.point.x, y: mark.y + offset.y - drag.point.y });
        this.position.setValue(drag.point);
        drag.onFinger = true;
        spring(this.catchUp, { x: 0, y: 0 }, motion.catchUp).start();
      });
    });
  }

  // 離したときは指の区画に吸い付いて選択を渡す。ほかの操作に指を取られたとき（release が null）は、押す前の位置へ戻り、選択は変えない。
  private settle(release: GestureResponderEvent | null) {
    const input = this.input;
    const drag = this.drag;
    if (!input || !input.size || !drag) return;
    this.drag = null;
    const { width, height } = input.size;
    const taken = release === null;
    // 速くはじいた指は move が届く前に離れることがあるので、離した位置でも動いたかを見る。
    if (release !== null) {
      drag.point = this.pointOf(release, drag.origin, input.size, input.radius);
      if (Math.hypot(drag.point.x - drag.start.x, drag.point.y - drag.start.y) >= input.motion.dragStart) drag.following = true;
    }
    const end = drag.following ? drag.point : drag.start;
    const taste = taken ? drag.from : tasteFromPoint(end.x, end.y, width, height);
    this.target = taste;
    spring(this.stretch, 1, input.motion.snap).start();
    if (taste === null) {
      this.position.stopAnimation();
      spring(this.scale, 0, input.motion.snap, true).start();
      return;
    }
    if (drag.following || taken) {
      this.position.stopAnimation();
      spring(this.position, tasteCenter(taste, width, height), input.motion.snap).start();
    }
    spring(this.scale, 1, input.motion.snap).start();
    if (!taken) input.onChange(taste);
  }
}

function useMark({ value, disabled, onChange }: { value: TasteValue | null; disabled: boolean; onChange: (value: TasteValue) => void }) {
  const theme = useTheme();
  const plot = useRef<ComponentRef<typeof View>>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [mark] = useState(() => new Mark());
  const { motion } = theme;
  const radius = theme.size.tasteMark / 2;
  useEffect(() => {
    mark.update({
      plot, size, disabled, onChange, radius,
      motion: { catchUp: motion.tasteCatchUp, snap: motion.tasteSnap, press: motion.tastePress, stretch: motion.tasteStretch, stretchMax: motion.tasteStretchMax, dragStart: motion.tasteDragStart },
    });
  }, [mark, size, disabled, onChange, radius, motion]);
  useEffect(() => { mark.place(value); }, [mark, value, size]);
  const onLayout = ({ nativeEvent: { layout } }: { nativeEvent: { layout: Size } }) =>
    setSize((current) => current?.width === layout.width && current.height === layout.height ? current : { width: layout.width, height: layout.height });
  return { plot, size, onLayout, mark };
}

// 味わいの図。縦が濃さ（上が濃い）、横が味の偏り（左が酸味、右が苦味）。
// 十字の線が軸、9 つの点が位置、中央の輪が「ちょうどいい」、塗った丸が選んだ位置。押すか引きずって離すと両軸が決まる。
// 選んだ位置は呼び出し元に渡すだけで、保存は呼び出し元が行う。選んだ位置の言葉は画面に出さず、まとまりの読み上げの値で伝える。
// まとまりの読み上げの要素は 9 つの位置の親にせず、図に重ねた兄弟の要素にする（親にすると 9 つの位置が読み上げから隠れる）。
export function TastePad({ label, value, saved, onChange, disabled = false, clearable = false }: TastePadProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  const { plot: plotRef, size, onLayout, mark } = useMark({ value, disabled, onChange });
  const hold = useRef<ScrollViewInstance>(null);
  const holdOffset = theme.size.tasteHold;
  const rest = () => hold.current?.scrollTo({ x: holdOffset, y: holdOffset, animated: false });
  // 戻したこと自体もスクロールの終わりとして届くので、元の位置にあるときは戻さない。
  const restIfMoved = ({ nativeEvent: { contentOffset } }: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (contentOffset.x !== holdOffset || contentOffset.y !== holdOffset) rest();
  };
  const axis = (text: string) => <AppText variant="overline" tone="textMuted" style={{ textAlign: 'center' }}>{text}</AppText>;
  const line = { position: 'absolute', backgroundColor: theme.colors.divider } as const;
  const markSize = theme.size.tasteMark;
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
        {...mark.responder.panHandlers}
        style={{ width: size.width, height: size.height, borderRadius: theme.radius.md, backgroundColor: theme.colors.surface }}
      >
        <View accessible={false} style={[line, { left: theme.space.lg, right: theme.space.lg, top: '50%', height: theme.borderWidth.regular }]} />
        <View accessible={false} style={[line, { top: theme.space.lg, bottom: theme.space.lg, left: '50%', width: theme.borderWidth.regular }]} />
        {indices.map((row) => (
          <View key={row} style={{ flex: 1, flexDirection: 'row' }}>
            {indices.map((column) => {
              const taste = tasteFromCell(row, column);
              const center = taste.strength === 0 && taste.bias === 0;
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
                  accessibilityState={{ selected: sameTaste(value, taste), disabled }}
                  onAccessibilityTap={() => { if (!disabled) onChange(taste); }}
                  style={{ flex: 1, minWidth: theme.size.tasteCell, minHeight: theme.size.tasteCell, alignItems: 'center', justifyContent: 'center' }}
                >
                  <View style={[{ borderRadius: theme.radius.full }, point]} />
                </View>
              );
            })}
          </View>
        ))}
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[{
            position: 'absolute', left: -markSize / 2, top: -markSize / 2, width: markSize, height: markSize, borderRadius: theme.radius.full,
            backgroundColor: disabled ? theme.colors.disabledText : theme.colors.primary,
          }, { transform: mark.transform }]}
        />
      </View>
    </ScrollView>
  );
  const plot = <View onLayout={onLayout} style={{ flex: 1, maxWidth: theme.size.tastePad, aspectRatio: 1 }}>{plotArea}</View>;
  const clear = clearable && value !== null;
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
        {/* 未記録に戻すボタンは「薄い」の行の右端に置き、図の中心をずらさない。 */}
        <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', minHeight: clearable ? theme.size.touch : undefined }}>
          <View style={{ flex: 1 }} />
          {axis('薄い')}
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            {clear && <IconButton icon="clear" label="味わいを未記録に戻す" tone="textMuted" disabled={disabled} onPress={() => onChange(null)} />}
          </View>
        </View>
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
