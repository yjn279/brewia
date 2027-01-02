import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type GestureResponderEvent, type HostInstance, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import * as Haptics from 'expo-haptics';
import { dialCycle, dialPosition, dialSpan, dialSpecs, dialText, dialTick, dialValue, nearestMajor, spokenDial, turnDial, unsetText, type DialKind, type DialSpec } from '@/logic/dial';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { useReduceMotion } from './Fade';
import { haptic } from './haptic';
import { Icon } from './Icon';

type DialProps = {
  // kind は数字の種類。目盛りの範囲と刻みは dialSpecs で決まる。
  kind: DialKind;
  // label は数字の名前（「湯量」「1 投目の注ぎ始めの時刻」）で、読み上げにも使う。kind か label が変わると、別の数字に替わったとみなす。
  label: string;
  // onChange で伝わった値は、そのまま value に返す。それ以外の値に変わると、ダイヤルがその位置へ移る。
  // 未入力は null で、目盛りを始まりの値 start（dialStarts、pourEndStart、pourWaterStart）に置く。目盛りを押して離すか動かすまで、値は伝えない。
  value: number | null;
  start: number;
  onChange: (value: number) => void;
  disabled?: boolean;
};

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;
// ダイヤルの外から渡すもの。gap は 1 目盛りの間隔と左右の遊び、hold は上下の遊び。
type ReelInput = { spec: DialSpec; start: number; gap: number; hold: number; disabled: boolean; onChange: (value: number) => void };

// 1 つの数字の目盛りの動き。スクロールの位置から値を決めて伝え、値から位置を決めて置く。
// 値を伝えるのは、指で引いている間（dragging）と、離したあと慣性で動いている間（coasting）と、1 目盛りの増減だけ。
class Reel {
  readonly initial: { x: number; y: number };
  private scroll: ScrollViewInstance | null = null;
  private motion: 'resting' | 'dragging' | 'coasting' = 'resting';
  // 引き始めてから止まるまでの間に、値が外から決まったか、別の数字に替わったか、使えなくなった。残りの動きでは値を伝えない。
  private muted = false;

  constructor(private input: ReelInput, private value: number | null) {
    this.initial = { x: this.offsetOf(this.shown), y: input.hold };
  }

  // 目盛りを置く値。
  private get shown() {
    return this.value ?? this.input.start;
  }

  update(input: ReelInput, scroll: ScrollViewInstance | null) {
    this.input = input;
    this.scroll = scroll;
  }

  // 外から決まった値に合わせる。自分が伝えた値なら、動いている途中の位置を保つ。
  place(value: number | null) {
    // 未入力の間は、始まりの値が変わっても置き直す。
    if (value !== null && value === this.value) return;
    this.value = value;
    this.halt();
  }

  // 動きを止めて、いまの値の位置に置く。
  halt() {
    this.mute();
    this.rest(false);
  }

  mute() {
    this.muted = true;
  }

  // 使えない間も指は受け取り（戻るスワイプに渡さない）、離すと元の位置へ戻す。
  readonly begin = () => {
    this.motion = 'dragging';
    this.muted = this.input.disabled;
  };

  readonly follow = ({ nativeEvent: { contentOffset } }: ScrollEvent) => {
    if (this.motion !== 'resting' && !this.muted) this.report(dialValue(this.input.spec, contentOffset.x / this.input.gap - 1));
  };

  // 指を離したときに目盛りの上にあれば、慣性の動きが起きないので、ここで止まったとみなす。
  readonly end = (event: ScrollEvent) => {
    this.motion = 'coasting';
    const { contentOffset, targetContentOffset } = event.nativeEvent;
    if (targetContentOffset && Math.abs(targetContentOffset.x - contentOffset.x) < 0.5) this.settle(event);
  };

  // 止まった位置が、いまの値の位置（両端の遊びの中や、慣性の途中で触れて止めた目盛りの間）でなければ、寄せる。
  // 寄せた動きの終わりも、止まった知らせとして届く。寄せるのは指で動かしたあとの 1 回だけにし、寄せ直しを繰り返さない。
  readonly settle = ({ nativeEvent: { contentOffset } }: ScrollEvent) => {
    if (this.motion !== 'coasting') return;
    this.motion = 'resting';
    if (Math.abs(contentOffset.x - this.offsetOf(this.shown)) >= 0.5 || contentOffset.y !== this.input.hold) this.rest(true);
  };

  turn(direction: 1 | -1) {
    if (this.input.disabled) return;
    this.report(turnDial(this.input.spec, this.shown, direction));
    this.halt();
  }

  // 目盛りを押して離した。未入力なら、置いている始まりの値を伝える。
  touch() {
    if (!this.input.disabled && this.value === null) this.report(this.input.start);
  }

  private report(value: number) {
    if (value === this.value) return;
    this.value = value;
    haptic(Haptics.selectionAsync());
    this.input.onChange(value);
  }

  private offsetOf(value: number) {
    return (dialPosition(this.input.spec, value) + 1) * this.input.gap;
  }

  private rest(animated: boolean) {
    this.scroll?.scrollTo({ x: this.offsetOf(this.shown), y: this.input.hold, animated });
  }
}

// 太い目盛りの左右に並ぶ目盛り。どの太い目盛りのまわりでも同じ形なので、動かすたびに描き直さない。
const Ticks = memo(function Ticks({ spec, reach }: { spec: DialSpec; reach: number }) {
  const theme = useTheme();
  const { gap, axis, line } = theme.dial;
  return Array.from({ length: 2 * reach + 1 }, (_, index) => {
    const order = index - reach;
    const length = dialTick(spec, order);
    return (
      <View key={order} style={{
        position: 'absolute', left: order * gap - line / 2, top: axis - theme.dial[length] / 2, width: line, height: theme.dial[length],
        borderRadius: theme.radius.full, backgroundColor: length === 'major' ? theme.colors.tickMajor : theme.colors.tick,
      }} />
    );
  });
});

// 目盛りと数字を、いまの値に最も近い太い目盛り center のまわりにだけ描く。描く数は範囲の広さによらない。
// 目盛りの並びは太い目盛りの間隔ごとに同じ形なので、center が変わるたびに並びごと移せば、続いて見える。両端の外の目盛りは、枠で切って隠す。
const Scale = memo(function Scale({ spec, center }: { spec: DialSpec; center: number }) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { gap, line, spare, label, labelScale } = theme.dial;
  const cycle = dialCycle(spec);
  const reach = Math.ceil((width / 2 + spare) / gap / cycle) * cycle;
  const orders = Array.from({ length: 2 * (reach / cycle) + 1 }, (_, index) => index - reach / cycle);
  const xOf = (value: number) => ((value - spec.min) / spec.step + 1) * gap;
  return (
    <>
      <View style={{ position: 'absolute', top: 0, bottom: 0, left: gap - line / 2, width: dialSpan(spec) * gap + line, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', top: 0, left: xOf(center) - gap + line / 2 }}><Ticks spec={spec} reach={reach} /></View>
      </View>
      {orders.map((order) => center + order * spec.major).filter((value) => value >= spec.min && value <= spec.max).map((value) => (
        <AppText key={value} variant="caption" tone="textMuted" maxScale={labelScale} numberOfLines={1}
          style={{ position: 'absolute', top: label, left: xOf(value) - (cycle * gap) / 2, width: cycle * gap, textAlign: 'center', fontVariant: ['tabular-nums'] }}>
          {dialText(spec, value)}
        </AppText>
      ))}
    </>
  );
});

// 慣性で回っている間にほかの面を押しても、外側のスクロール（下から出る面を開いた画面の本文）にその指を取らせず、押した操作を通す。
const contained = { onScrollShouldSetResponder: (event: GestureResponderEvent) => { event.stopPropagation(); return false; } };

// 数字を、左右に回して決める目盛りのダイヤル。中央の印の目盛りが値で、1 目盛りごとに触覚を返す。払うと慣性で回り、必ず目盛りの上で止まる。
// 左端の「−」を押すと 1 目盛り減り、右端の「＋」を押すと 1 目盛り増える。刻みに乗らない値は、動かすまでそのまま保つ。
// 値は呼び出し元に渡すだけで、数字の表示と保存は呼び出し元が行う。
export function Dial(props: DialProps) {
  // 別の数字に替わったら作り直し、前の数字の動きを新しい数字に持ち込まない。
  return <DialReel key={`${props.kind} ${props.label}`} {...props} />;
}

function DialReel({ kind, label, value, start, onChange, disabled = false }: DialProps) {
  const theme = useTheme();
  const still = useReduceMotion();
  const spec = dialSpecs[kind];
  const { height, gap, side, axis, mark, hold } = theme.dial;
  const frame = useRef<HostInstance>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const input = { spec, start, gap, hold, disabled, onChange };
  const [reel] = useState(() => new Reel(input, value));
  useLayoutEffect(() => { reel.update(input, scroll.current); });
  useLayoutEffect(() => { reel.place(value); }, [reel, value, start]);
  useLayoutEffect(() => { if (disabled) reel.halt(); }, [reel, disabled]);
  useEffect(() => () => reel.mute(), [reel]);
  // 押しているボタンの向き。0 はどちらでもない。
  const [pressed, setPressed] = useState<-1 | 0 | 1>(0);
  const directionAt = (pageX: number) => {
    const rect = frame.current?.getBoundingClientRect();
    if (!rect) throw new Error('ダイヤルの枠が置かれていません。');
    return pageX < rect.left + side ? -1 : pageX > rect.right - side ? 1 : 0;
  };
  const press = (pageX: number) => {
    const direction = directionAt(pageX);
    if (direction === 0) reel.touch();
    else reel.turn(direction);
  };
  // 左右のボタンは見た目だけを目盛りに重ね、押す操作は下のスクロールの中で受ける。ボタンの上から引き始めても、ダイヤルが回る。
  const button = (direction: 1 | -1) => (
    <View pointerEvents="none" style={{
      position: 'absolute', top: 0, bottom: 0, left: direction < 0 ? 0 : undefined, right: direction > 0 ? 0 : undefined, width: side,
      alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.surface,
    }}>
      <View style={{ opacity: pressed === direction ? theme.opacity.pressed : theme.opacity.resting }}>
        <Icon name={direction < 0 ? 'decrease' : 'increase'} tone={disabled ? 'disabledText' : 'text'} />
      </View>
    </View>
  );
  return (
    <View
      {...contained}
      ref={frame}
      accessible
      accessibilityRole="adjustable"
      accessibilityLanguage="ja-JP"
      accessibilityLabel={label}
      accessibilityValue={{ text: value === null ? unsetText(kind) : spokenDial(spec, value) }}
      accessibilityState={{ disabled }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent: { actionName } }) => reel.turn(actionName === 'increment' ? 1 : -1)}
      style={{ height, borderRadius: theme.radius.surface, overflow: 'hidden', backgroundColor: theme.colors.surface, boxShadow: theme.shadows.surface }}
    >
      {/* 目盛りは、四辺に遊びを持つ縦横のスクロールの中に置く。両端でも遊びの分だけ動けるので、触れた指はどの向きに動かしてもこのスクロールが取り、
          戻るスワイプ・本文の縦のスクロールは始まらない。左右の遊びは 1 目盛りの間隔と同じにし、止まる位置（snapToInterval）を目盛りとそろえる。 */}
      <ScrollView
        ref={scroll}
        horizontal
        style={StyleSheet.absoluteFill}
        contentContainerStyle={{ height: height + 2 * hold, paddingHorizontal: '50%' }}
        contentOffset={reel.initial}
        bounces={false}
        snapToInterval={gap}
        decelerationRate={still ? 'fast' : 'normal'}
        scrollsToTop={false}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={reel.follow}
        onScrollBeginDrag={reel.begin}
        onScrollEndDrag={reel.end}
        onMomentumScrollEnd={reel.settle}
      >
        <View style={{ width: (dialSpan(spec) + 2) * gap, height, marginTop: hold }}>
          <Scale spec={spec} center={nearestMajor(spec, value ?? start)} />
        </View>
        <Pressable
          accessible={false}
          disabled={disabled}
          onPressIn={({ nativeEvent: { pageX } }) => setPressed(directionAt(pageX))}
          onPressOut={() => setPressed(0)}
          onPress={({ nativeEvent: { pageX } }) => press(pageX)}
          style={StyleSheet.absoluteFill}
        />
      </ScrollView>
      <View pointerEvents="none" style={{
        position: 'absolute', left: '50%', top: axis - mark.height / 2, width: mark.width, height: mark.height, marginLeft: -mark.width / 2,
        borderRadius: theme.radius.full, backgroundColor: disabled ? theme.colors.disabledText : theme.colors.text,
      }} />
      {button(-1)}
      {button(1)}
    </View>
  );
}
