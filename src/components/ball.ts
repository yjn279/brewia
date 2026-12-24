import { Animated, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

export type Spot = { x: number; y: number };
export type Spring = { stiffness: number; damping: number; mass: number };
type ScrollEvent = NativeSyntheticEvent<Pick<NativeScrollEvent, 'contentOffset' | 'targetContentOffset' | 'velocity'>>;
// 丸の外から渡すもの。low と high は、丸の中心が動ける範囲。onMove は指で動かしているあいだ、onDrop は離したときに、丸の中心を受け取る。
type BallInput = { low: number; high: number; onMove: (spot: Spot) => void; onDrop: (spot: Spot) => void };

const each = (of: (axis: 'x' | 'y') => number): Spot => ({ x: of('x'), y: of('y') });
const STILL: Spot = { x: 0, y: 0 };

// 指でつかんで動かせる丸の動き。丸の中心は、home から、つかむ範囲のスクロールの位置 pull を引いた所。指はスクロールだけを動かし、丸はネイティブの駆動で指に付いて動く。
// 指を離してもスクロールは戻さず、その位置 offset の分だけ home をずらして、丸を置く場所に合わせる。
export class Ball {
  readonly pull: Animated.ValueXY;
  private readonly home: Animated.ValueXY;
  private input: BallInput | null = null;
  private shown = false;
  private speed = STILL;
  // つかんで動かしているあいだの、最後に届いたスクロールの位置。つかんでいなければ null。
  private held: Spot | null = null;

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

  // 丸を spot に置く。見えていた丸は、離したときの速さのまま滑る。見えていなかった丸と、「視差効果を減らす」（still）では、動かさずに置く。
  place(spot: Spot, { shown, still, spring }: { shown: boolean; still: boolean; spring: Spring }) {
    const slides = this.shown && shown && !still;
    const speed = this.speed;
    this.spot = spot;
    this.shown = shown;
    this.speed = STILL;
    const home = each((axis) => spot[axis] + this.offset[axis]);
    if (slides) Animated.spring(this.home, { toValue: home, velocity: speed, ...spring, useNativeDriver: true }).start();
    else this.home.setValue(home);
  }

  readonly begin = () => {
    this.held = this.offset;
  };

  readonly follow = ({ nativeEvent: { contentOffset } }: ScrollEvent) => {
    if (!this.held) return;
    this.held = contentOffset;
    this.require().onMove(this.at(contentOffset));
  };

  readonly end = ({ nativeEvent: { contentOffset, targetContentOffset = contentOffset, velocity } }: ScrollEvent) => {
    if (!this.held) return;
    const free = this.freeAt(contentOffset);
    const spot = this.rest(contentOffset, targetContentOffset);
    // スクロールの速さは 1 ミリ秒あたりで、丸と逆向き。指が面の外まで出ていた向きには、速さを引き継がない。
    this.speed = each((axis) => (velocity && free[axis] === spot[axis] ? -velocity[axis] * 1000 : 0));
    this.require().onDrop(spot);
  };

  // つかんでいる途中で、つかむ範囲がなくなった。いま見えている所で手放し、次の place で場所へ戻る。
  cancel() {
    if (!this.held) return;
    const { held } = this;
    this.rest(held, held);
    this.pull.setValue(held);
  }

  // スクロールが offset にあるときに指を離し、target で止まる。丸の見えている中心を返す。
  private rest(offset: Spot, target: Spot): Spot {
    const spot = this.at(offset);
    this.held = null;
    this.offset = { x: target.x, y: target.y };
    // 指が面の外まで出ていたら、丸の見えている所から動かす。
    this.home.setValue(each((axis) => spot[axis] + offset[axis]));
    return spot;
  }

  private freeAt(offset: Spot): Spot {
    return each((axis) => this.spot[axis] + this.offset[axis] - offset[axis]);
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
