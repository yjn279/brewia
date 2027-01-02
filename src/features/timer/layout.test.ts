import { themes } from '../../theme/tokens';
import { cardsHeight, readyLayout, runningLayout } from './layout';

const { ring, size, space, tip, typography } = themes.light;

const large = { width: 402, height: 874, top: 62, bottom: 34 };
const small = { width: 375, height: 667, top: 20, bottom: 0 };

// 標準の文字の高さ。吹き出し 1 つと、条件の下の 1 行の文（前回の味わいがないときの文）、n 行の注ぎ方の文。
const bubble = tip.gap + tip.arrow.height + 2 * tip.inset + typography.button.lineHeight;
const guide = space.gap + typography.caption.lineHeight;
const plan = (lines: number) => space.gap + lines * typography.label.lineHeight;

// raised は、使う豆の行と条件の面の間に入る吹き出しの高さ。
type Scene = { rows?: 1 | 2; raised?: number; below?: number; footerTip?: number };

const SCENES: [string, Scene][] = [
  ['文も吹き出しもない用意', {}],
  ['前回の味わいがない用意の文', { below: guide }],
  ['数字の吹き出しと文', { below: bubble + guide }],
  ['開始の吹き出しと文', { below: guide, footerTip: bubble }],
  ['豆かプリセットの吹き出しと文', { below: guide, raised: bubble }],
  ['提案の文が 2 行と吹き出し', { below: plan(2), footerTip: bubble }],
  ['条件が 1 段の用意', { rows: 1 }],
  ['条件が 1 段の用意と吹き出しと文', { rows: 1, below: bubble + guide }],
];

// 全場面を、2 つの画面の大きさと、プリセットの行のあるなしで並べる。
const PLACES = SCENES.flatMap(([name, { rows = 2, raised = 0, below, footerTip }]) => [large, small].flatMap((screen) => [false, true].map((listed) => {
  const cards = cardsHeight(rows, listed) + raised;
  const ready = readyLayout(screen, { rows, listed, cards, below, footerTip });
  const head = screen.top + space.headerTop + size.touch;
  const button = screen.height - Math.max(screen.bottom, space.gap) - size.button;
  return { name: `${name}（幅 ${screen.width}${listed ? '、プリセットの行' : ''}）`, screen, ready, head, button, below: cards + (below ?? 0) + (footerTip ?? 0) };
})));

describe('用意の並び', () => {
  it.each(PLACES)('$name は、円の上下の余白が釣り合う', ({ ready, head }) => {
    if (ready.diameter === ring.least) return;
    expect(Math.abs((ready.top - head) - (ready.card - ready.top - ready.diameter))).toBeLessThanOrEqual(1);
  });

  it.each(PLACES)('$name は、円と下の面が重ならず、送らずに収まる', ({ ready, head, button, below }) => {
    expect(ready.top).toBeGreaterThanOrEqual(head + space.md);
    expect(ready.top + ready.diameter + space.md).toBeLessThanOrEqual(ready.card);
    expect(ready.card + below).toBeLessThanOrEqual(button - space.gap);
  });

  it('下に加わるものが多くても、円は読める大きさより小さくしない', () => {
    expect(readyLayout(small, { listed: true, below: 300 }).diameter).toBe(93);
  });
});

describe('計測中の並び', () => {
  it.each(PLACES)('$name のあとは、円の位置と直径が直前の用意と同じで、下の面が本文の終わりまでを占める', ({ screen, ready, button }) => {
    const running = runningLayout(screen, ready, 0);
    expect([running.top, running.diameter]).toEqual([ready.top, ready.diameter]);
    expect(running.card + running.slot).toBe(button - space.gap);
    expect(running.slot).toBeGreaterThanOrEqual(size.card);
  });

  it.each(PLACES)('$name のあとに下の帯の吹き出しが出ても、下の面は読める高さで、円と重ならない', ({ screen, ready, button }) => {
    const running = runningLayout(screen, ready, bubble);
    expect(running.card + running.slot).toBe(button - space.gap - bubble);
    expect(running.slot).toBeGreaterThanOrEqual(size.card);
    expect(running.top + running.diameter + space.md).toBeLessThanOrEqual(running.card);
  });

  it.each(PLACES)('$name のあとに下の面がなければ、下の帯の吹き出しが出ても本文は収まり、円の大きさは変わらない', ({ screen, ready, button }) => {
    const running = runningLayout(screen, ready, bubble, false);
    expect(running.card + running.slot).toBe(button - space.gap - bubble);
    expect(running.diameter).toBe(ready.diameter);
  });

  it('下の面がないときの円は、上端の行と下の帯のボタンの中央', () => {
    const { middle, diameter } = runningLayout(large, readyLayout(large), 0, false);
    expect(middle - 112).toBe(784 - middle - diameter);
  });
});
