import { Animated } from 'react-native';
import { themes } from '../theme/tokens';
import { Ball, type Spot } from './ball';

const PLAY = 1000;
const { spring } = themes.light.motion;

// 真ん中（181, 181）に置いた丸。中心が動けるのは 45〜317。指を (dx, dy) 動かすと、スクロールは逆向きに動く。
function setup() {
  const ball = new Ball({ x: 181, y: 181 }, { x: PLAY, y: PLAY });
  const center = ball.center(45, 317);
  const moves: Spot[] = [], drops: Spot[] = [];
  ball.update({ low: 45, high: 317, onMove: (spot) => moves.push(spot), onDrop: (spot) => drops.push(spot) });
  // 動きの途中を待たずに、収まった形で確かめる。
  const place = (spot: Spot) => ball.place(spot, { shown: true, still: true, spring });
  place({ x: 181, y: 181 });
  const event = (offset: Spot, velocity = { x: 0, y: 0 }) => ({ nativeEvent: { contentOffset: offset, velocity } }) as Parameters<Ball['end']>[0];
  let offset = ball.start;
  return {
    ball, place, moves, drops, event,
    // 丸の見えている中心。
    seen: () => {
      const valueOf = (node: Animated.AnimatedInterpolation<number>) => (node as unknown as { __getValue: () => number }).__getValue();
      return { x: valueOf(center.x), y: valueOf(center.y) };
    },
    grab: () => { offset = ball.start; ball.begin(); },
    drag: (dx: number, dy: number) => {
      offset = { x: offset.x - dx, y: offset.y - dy };
      ball.pull.setValue(offset);
      ball.follow(event(offset));
    },
    release: () => ball.end(event(offset)),
  };
}

describe('つかんで動かす丸', () => {
  it('指の動いた分だけ動き、離した所を渡し、置いた場所に収まる', () => {
    const { grab, drag, release, place, seen, moves, drops } = setup();
    grab();
    drag(-60, -70);
    expect(seen()).toEqual({ x: 121, y: 111 });
    expect(moves).toEqual([{ x: 121, y: 111 }]);
    release();
    expect(drops).toEqual([{ x: 121, y: 111 }]);
    expect(seen()).toEqual({ x: 121, y: 111 });
    place({ x: 88, y: 88 });
    expect(seen()).toEqual({ x: 88, y: 88 });
  });

  it('何度動かしても、置いた場所から指に付いて動く', () => {
    const { grab, drag, release, place, seen } = setup();
    for (const [dx, dy, x, y] of [[90, 90, 274, 274], [-180, 10, 88, 274], [100, -90, 181, 181]]) {
      const from = seen();
      grab();
      drag(dx, dy);
      expect(seen()).toEqual({ x: from.x + dx, y: from.y + dy });
      release();
      place({ x, y });
      expect(seen()).toEqual({ x, y });
    }
  });

  // 指の速さ（1 ミリ秒あたり）と、そのときに置く場所から、ばねに渡す初めの速さ（1 秒あたり）。場所までの長さの 15 倍（damping ÷ 2）を超えない。
  it.each([
    ['場所へ向かう、ゆっくりした速さは、そのまま引き継ぐ', 0.3, 274, 300],
    ['場所へ向かう速すぎる速さは、行き過ぎない速さに抑える', 2, 274, 645],
    ['場所と逆へ向かう速さは、引き継がない', 0.3, 181, 0],
    ['もう場所にいれば、引き継がない', 2, 231, 0],
  ])('%s', (_, speed, x, expected) => {
    const { ball, grab, drag, event } = setup();
    const spring = jest.spyOn(Animated, 'spring');
    grab();
    drag(50, 0);
    ball.end(event({ x: PLAY - 50, y: PLAY }, { x: -speed, y: 0 }));
    ball.place({ x, y: 181 }, { shown: true, still: false, spring: themes.light.motion.spring });
    const { velocity } = spring.mock.calls[0][1] as { velocity: Spot };
    expect(velocity.x).toBeCloseTo(expected);
    expect(velocity.y).toBeCloseTo(0);
    spring.mockRestore();
  });

  it('面の外まで引いても端で止まり、離すと見えている所から動く', () => {
    const { grab, drag, release, seen, drops } = setup();
    grab();
    drag(500, 20);
    expect(seen()).toEqual({ x: 317, y: 201 });
    release();
    expect(drops).toEqual([{ x: 317, y: 201 }]);
    expect(seen()).toEqual({ x: 317, y: 201 });
  });

  it('つかんでいる途中でつかむ範囲がなくなったら、見えている所で手放し、場所へ戻れる。あとから届いた動きは受けない', () => {
    const { ball, grab, drag, release, place, seen, moves, drops } = setup();
    grab();
    drag(40, 30);
    ball.cancel();
    expect(seen()).toEqual({ x: 221, y: 211 });
    ball.follow({ nativeEvent: { contentOffset: { x: 0, y: 0 } } } as Parameters<Ball['follow']>[0]);
    release();
    expect(moves).toHaveLength(1);
    expect(drops).toEqual([]);
    place({ x: 181, y: 181 });
    expect(seen()).toEqual({ x: 181, y: 181 });
    grab();
    drag(10, 0);
    expect(seen()).toEqual({ x: 191, y: 181 });
  });

  it('つかんでいなければ、手放しても何も変わらない', () => {
    const { ball, seen } = setup();
    ball.cancel();
    expect(seen()).toEqual({ x: 181, y: 181 });
    expect(ball.start).toEqual({ x: PLAY, y: PLAY });
  });
});
