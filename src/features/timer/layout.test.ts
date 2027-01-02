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
type Scene = { screen: typeof large; listed?: boolean; rows?: 1 | 2; raised?: number; below?: number; footerTip?: number };

// 大きな文字では文と吹き出しの分を数えないので、文も吹き出しもない場面と同じ並びになる。
const SCENES: [string, Scene][] = [
  ['幅 402、文も吹き出しもない', { screen: large }],
  ['幅 402、プリセットの行、開始の吹き出しと文', { screen: large, listed: true, below: guide, footerTip: bubble }],
  ['幅 402、条件が 1 段、数字の吹き出しと文', { screen: large, rows: 1, below: bubble + guide }],
  ['幅 375、プリセットの行、文も吹き出しもない（大きな文字も同じ）', { screen: small, listed: true }],
  ['幅 375、プリセットの行、提案の文が 2 行と吹き出し', { screen: small, listed: true, below: plan(2), footerTip: bubble }],
  ['幅 375、豆かプリセットの吹き出しと文', { screen: small, raised: bubble, below: guide }],
];

function place({ screen, listed = false, rows = 2, raised = 0, below = 0, footerTip = 0 }: Scene) {
  const cards = cardsHeight(rows, listed) + raised;
  const ready = readyLayout(screen, { rows, listed, cards, below, footerTip });
  const head = screen.top + space.headerTop + size.touch;
  const button = screen.height - Math.max(screen.bottom, space.gap) - size.button;
  return { ready, head, button, under: cards + below + footerTip };
}

describe('用意の並び', () => {
  it.each(SCENES)('%s は、円の上下の余白が釣り合い、下の面と重ならず、送らずに収まる', (_, scene) => {
    const { ready, head, button, under } = place(scene);
    expect(ready.top).toBeGreaterThanOrEqual(head + space.md);
    expect(ready.top + ready.diameter + space.md).toBeLessThanOrEqual(ready.card);
    expect(ready.card + under).toBeLessThanOrEqual(button - space.gap);
    // 円をいちばん小さくする場面では、余白をそろえられない。
    if (ready.diameter > ring.least) expect(Math.abs((ready.top - head) - (ready.card - ready.top - ready.diameter))).toBeLessThanOrEqual(1);
  });

  it('下に加わるものが多くても、円は読める大きさより小さくしない', () => {
    expect(readyLayout(small, { listed: true, below: 300 }).diameter).toBe(93);
  });
});

describe('計測中の並び', () => {
  it.each(SCENES)('%s のあとは、円が用意と同じで、下の面が本文の終わりまでを占める', (_, scene) => {
    const { ready, button } = place(scene);
    const running = runningLayout(scene.screen, ready, 0);
    expect([running.top, running.diameter]).toEqual([ready.top, ready.diameter]);
    expect(running.card + running.slot).toBe(button - space.gap);
    expect(running.slot).toBeGreaterThanOrEqual(size.card);
    // 下の帯の吹き出しが出ても、面は読める高さで、円と重ならない。
    const tipped = runningLayout(scene.screen, ready, bubble);
    expect(tipped.card + tipped.slot).toBe(button - space.gap - bubble);
    expect(tipped.slot).toBeGreaterThanOrEqual(size.card);
    expect(tipped.top + tipped.diameter + space.md).toBeLessThanOrEqual(tipped.card);
  });

  it('下の面がなければ、下の帯の吹き出しが出ても本文は収まり、円は動かない', () => {
    const { ready, button } = place({ screen: large, rows: 1 });
    const running = runningLayout(large, ready, bubble, false);
    expect(running.card + running.slot).toBe(button - space.gap - bubble);
    expect([running.top, running.diameter]).toEqual([ready.top, ready.diameter]);
  });

  it('予定のない計測の円の位置は、上端の行と下の帯のボタンの中央', () => {
    const { middle, diameter } = runningLayout(large, readyLayout(large), 0, false);
    expect(middle - 112).toBe(784 - middle - diameter);
  });
});
