import { Animated, type GestureResponderEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

export type Spot = { x: number; y: number };
export type Spring = { stiffness: number; damping: number; mass: number };
type ScrollEvent = NativeSyntheticEvent<Pick<NativeScrollEvent, 'contentOffset' | 'velocity'>>;
type TouchEvent = { timeStamp: number; nativeEvent: Pick<GestureResponderEvent['nativeEvent'], 'identifier' | 'pageX' | 'pageY' | 'touches'> };
// 丸の外から渡すもの。low と high は、丸の中心が動ける範囲。still は「視差効果を減らす」の設定、spring は丸を動かすばね。
// onMove は指で動かしているあいだ、onDrop は離したときに、丸の中心を受け取る。
type BallInput = { low: number; high: number; still: boolean; spring: Spring; onMove: (spot: Spot) => void; onDrop: (spot: Spot) => void };

const each = (of: (axis: 'x' | 'y') => number): Spot => ({ x: of('x'), y: of('y') });
const STILL: Spot = { x: 0, y: 0 };
// 指が動いてから、スクロールの始まりが届くまでの、ふだんの遅れ（ミリ秒）。画面の 1 コマ分。
const DELAY = 16;

// 指でつかんで動かせる丸の動き。丸の中心は、home から、つかむ範囲のスクロールの位置 pull を引いた所。指はスクロールだけを動かし、丸はネイティブの駆動で指に付いて動く。
// 指を離してもスクロールは戻さず、その位置 offset の分だけ home をずらして、丸を置く場所に合わせる。
// スクロールは、指の動きを認めた所から数え始める。それまでに指が動いた長さ（速く払うほど長い）は、触れてからの指の位置で測り、home に足して追い付かせる。
// 右へ引いたときは、前の画面へ戻るスワイプの見分けが、数え始める前に指の知らせを取り上げる。そのあと数え始めるまでの動きは測れないので、離したときの速さから補う。
export class Ball {
  readonly pull: Animated.ValueXY;
  private readonly home: Animated.ValueXY;
  private input: BallInput | null = null;
  private shown = false;
  // 離したときの、丸の中心と速さ（1 秒あたり）。
  private thrown: { from: Spot; speed: Spot } | null = null;
  // つかんで動かしているあいだの、最後に届いたスクロールの位置。つかんでいなければ null。
  private held: Spot | null = null;
  // 触れている指の番号、触れた位置、いまの位置（画面の上）とその時刻、知らせを取り上げられたか。
  private finger = { id: -1, from: STILL, to: STILL, at: 0, taken: false };
  // スクロールが数えなかった指の動きの、長さと、長さを測れなかった時間（ミリ秒）。
  private missed = STILL;
  private unseen = 0;

  constructor(private spot: Spot, private offset: Spot) {
    this.home = new Animated.ValueXY(each((axis) => spot[axis] + offset[axis]));
    this.pull = new Animated.ValueXY(offset);
  }

  // つかむ範囲を置くときの、スクロールの始まりの位置。
  get start(): Spot {
    return this.offset;
  }

  center(low: number, high: number) {
    const within = (home: Animated.Value, pull: Animated.Value) => Animated.subtract(home, pull).interpolate({ inputRange: [low, high], outputRange: [low, high], extrapolate: 'clamp' });
    return { x: within(this.home.x, this.pull.x), y: within(this.home.y, this.pull.y) };
  }

  update(input: BallInput) {
    this.input = input;
  }

  // 丸を spot に置く。見えていた丸は滑り、見えていなかった丸と、「視差効果を減らす」（still）では、動かさずに置く。
  // 離したときの速さは、置く場所へ向かう分だけを引き継ぐ。近いのに速いと行き過ぎて戻るので、行き過ぎない速さまでに抑える。
  place(spot: Spot, { shown, still, spring }: { shown: boolean; still: boolean; spring: Spring }) {
    const slides = this.shown && shown && !still;
    const { from, speed } = this.thrown ?? { from: spot, speed: STILL };
    this.spot = spot;
    this.shown = shown;
    this.missed = STILL;
    this.thrown = null;
    const home = each((axis) => spot[axis] + this.offset[axis]);
    const velocity = each((axis) => {
      const most = ((spot[axis] - from[axis]) * spring.damping) / (2 * spring.mass);
      return most > 0 ? Math.min(most, Math.max(0, speed[axis])) : Math.max(most, Math.min(0, speed[axis]));
    });
    if (slides) Animated.spring(this.home, { toValue: home, velocity, ...spring, useNativeDriver: true }).start();
    else this.home.setValue(home);
  }

  // 指が触れた。あとから触れた別の指は見ない。
  readonly touch = ({ timeStamp: at, nativeEvent: { identifier: id, pageX: x, pageY: y, touches } }: TouchEvent) => {
    if (touches.length === 1) this.finger = { id, from: { x, y }, to: { x, y }, at, taken: false };
  };

  // 指が動いた。
  readonly slip = ({ timeStamp: at, nativeEvent: { identifier: id, pageX: x, pageY: y } }: TouchEvent) => {
    if (id === this.finger.id) this.finger = { ...this.finger, to: { x, y }, at };
  };

  // 指の知らせが取り上げられた。そのときの位置は届く。
  readonly lose = (event: TouchEvent) => {
    this.slip(event);
    if (event.nativeEvent.identifier === this.finger.id) this.finger.taken = true;
  };

  // スクロールが始まった。ここまでに指が動いた長さの分だけ、丸を追い付かせる。
  readonly begin = ({ timeStamp }: { timeStamp: number }) => {
    const { from, to, at, taken } = this.finger;
    this.held = this.offset;
    this.unseen = taken ? Math.max(0, timeStamp - at - DELAY) : 0;
    this.missed = each((axis) => to[axis] - from[axis]);
    const { still, spring } = this.require();
    const home = each((axis) => this.spot[axis] + this.offset[axis] + this.missed[axis]);
    if (still) this.home.setValue(home);
    else Animated.spring(this.home, { toValue: home, ...spring, useNativeDriver: true }).start();
  };

  readonly follow = ({ nativeEvent: { contentOffset } }: ScrollEvent) => {
    if (!this.held) return;
    this.held = contentOffset;
    this.require().onMove(this.at(contentOffset));
  };

  // 指が離れた。スクロールは惰性で動かずに、その場で止まる。
  readonly end = ({ nativeEvent: { contentOffset, velocity } }: ScrollEvent) => {
    if (!this.held) return;
    // スクロールの速さは 1 ミリ秒あたりで、丸と逆向き。
    const speed = velocity ? each((axis) => -velocity[axis]) : STILL;
    this.missed = each((axis) => this.missed[axis] + speed[axis] * this.unseen);
    const spot = this.rest(contentOffset);
    this.thrown = { from: spot, speed: each((axis) => speed[axis] * 1000) };
    this.require().onDrop(spot);
  };

  // つかんでいる途中で、つかむ範囲がなくなった。いま見えている所で手放し、次の place で場所へ戻る。
  cancel() {
    if (!this.held) return;
    const { held } = this;
    this.rest(held);
    this.pull.setValue(held);
  }

  // スクロールを offset で止めたことにする。丸の見えている中心を返す。
  private rest(offset: Spot): Spot {
    const spot = this.at(offset);
    const free = this.freeAt(offset);
    this.held = null;
    this.offset = { x: offset.x, y: offset.y };
    // 指が面の外まで出ていたら、丸の見えている所から動かす。
    for (const axis of ['x', 'y'] as const) if (free[axis] !== spot[axis]) this.home[axis].setValue(spot[axis] + offset[axis]);
    return spot;
  }

  // 面の端で止めないときの、丸の中心。触れてからの指の動きと同じだけ動く。
  private freeAt(offset: Spot): Spot {
    return each((axis) => this.spot[axis] + this.missed[axis] + this.offset[axis] - offset[axis]);
  }

  private at(offset: Spot): Spot {
    const { low, high } = this.require();
    const free = this.freeAt(offset);
    return each((axis) => Math.min(high, Math.max(low, free[axis])));
  }

  private require(): BallInput {
    if (!this.input) throw new Error('丸の動ける範囲が決まっていません。');
    return this.input;
  }
}
