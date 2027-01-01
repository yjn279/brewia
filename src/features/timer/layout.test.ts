import { themes } from '../../theme/tokens';
import { cardsHeight, timerLayout, timerSpace } from './layout';

const { size, space, tip, typography } = themes.light;

const large = { width: 402, height: 874, top: 62, bottom: 34 };
const small = { width: 375, height: 667, top: 20, bottom: 0 };

// 標準の文字の高さ。吹き出し 1 つと、条件の下の 1 行の文（前回の味わいがないときの文）、n 行の注ぎ方の文。
const bubble = tip.gap + tip.arrow.height + 2 * tip.inset + typography.button.lineHeight;
const guide = space.gap + typography.caption.lineHeight;
const plan = (lines: number) => space.gap + lines * typography.label.lineHeight;

// raised は、使う豆の行と条件の面の間に入る吹き出しの高さ。
type Scene = { running?: boolean; rows?: 1 | 2; raised?: number; below?: number; footerTip?: number };

// 画面の並び。円の下に md、面、面の下の吹き出しと文、本文の終わりの余白（gap - md）が続き、下の帯（吹き出し、md、ボタン）の上で終わる。
function arrange(screen: typeof large, listed: boolean, { running = false, rows = 2, raised = 0, below = 0, footerTip = 0 }: Scene) {
  const cards = running ? size.card : cardsHeight(rows, listed) + raised;
  const { slot, extra } = timerSpace({ running, rows, listed, cards, below, footerTip });
  const { diameter, top } = timerLayout({ ...screen, rows, listed, extra });
  const footer = screen.height - Math.max(screen.bottom, space.gap) - size.button - space.md - footerTip;
  return { top, clear: footer - (space.gap - space.md) - below - Math.max(slot, cards) - (top + diameter + space.md) };
}

const SCENES: [string, Scene][] = [
  ['文も吹き出しもない用意', {}],
  ['前回の味わいがない用意の文', { below: guide }],
  ['数字の吹き出しと文', { below: bubble + guide }],
  ['開始の吹き出しと文', { below: guide, footerTip: bubble }],
  ['豆かプリセットの吹き出しと文', { below: guide, raised: bubble }],
  ['提案の文が 2 行と吹き出し', { below: plan(2), footerTip: bubble }],
  ['条件が 1 段の用意と吹き出しと文', { rows: 1, below: bubble + guide }],
  ['計測中の吹き出し', { running: true, footerTip: bubble }],
];

describe('用意と計測中の並び', () => {
  it.each(SCENES)('%s は、送らずに収まり、円と下の面が重ならず、プリセットの行があっても円の上端が変わらない', (_, scene) => {
    for (const screen of [large, small]) {
      const [without, listed] = [false, true].map((row) => arrange(screen, row, scene));
      expect(without.clear).toBeGreaterThanOrEqual(0);
      expect(listed.clear).toBeGreaterThanOrEqual(0);
      expect(listed.top).toBe(without.top);
    }
  });

  it('下に加わるものが多くても、円は読める大きさより小さくしない', () => {
    expect(timerLayout({ ...small, extra: 300, listed: true }).diameter).toBe(105);
  });
});
