import { themes } from '../../theme/tokens';
import { cardsHeight, timerLayout, timerSpace } from './layout';

const { size, space, tip, typography } = themes.light;

const large = { width: 402, height: 874, top: 62, bottom: 34 };
const small = { width: 375, height: 667, top: 20, bottom: 0 };

// 標準の文字の高さ。吹き出し 1 つと、条件の下の 1 行の文（目安か、前回の味わいがないときの文）、n 行の注ぎ方の文。
const bubble = tip.gap + tip.arrow.height + 2 * tip.inset + typography.button.lineHeight;
const guide = space.gap + typography.caption.lineHeight;
const plan = (lines: number) => space.gap + lines * typography.label.lineHeight;

type Scene = { running?: boolean; rows?: 1 | 2; cards?: number; below?: number; footerTip?: number };

// 画面の並び。円の下に md、面、面の下の吹き出しと文、本文の終わりの余白（gap - md）が続き、下の帯（吹き出し、md、ボタン）の上で終わる。
function arrange(screen: typeof large, { running = false, rows = 2, cards = running ? size.card : cardsHeight(rows), below = 0, footerTip = 0 }: Scene) {
  const { slot, extra } = timerSpace({ running, rows, cards, below, footerTip });
  const { diameter, top } = timerLayout({ ...screen, rows, extra });
  const footer = screen.height - Math.max(screen.bottom, space.gap) - size.button - space.md - footerTip;
  return { diameter, top, clear: footer - (space.gap - space.md) - below - Math.max(slot, cards) - (top + diameter + space.md) };
}

describe('用意と計測中の並び', () => {
  it.each<[string, Scene, [number, number], [number, number]]>([
    ['文も吹き出しもない用意', {}, [330, 188], [267, 82]],
    ['初めての用意（数字の吹き出しと目安の文）', { below: bubble + guide }, [324, 124], [179, 82]],
    ['初めての用意（開始の吹き出しと目安の文）', { below: guide, footerTip: bubble }, [324, 124], [179, 82]],
    ['前回の味わいがない用意の文', { below: guide }, [330, 165], [235, 82]],
    ['前回の味わいがない用意（数字の吹き出しと文）', { below: bubble + guide }, [324, 124], [179, 82]],
    ['前回の味わいがない用意（開始の吹き出しと文）', { below: guide, footerTip: bubble }, [324, 124], [179, 82]],
    ['前回の味わいがない用意（豆かプリセットの吹き出しと文）', { below: guide, cards: cardsHeight(2) + bubble }, [324, 124], [179, 82]],
    ['提案の文が 1 行', { below: plan(1) }, [330, 161], [229, 82]],
    ['提案の文が 1 行と吹き出し', { below: plan(1), footerTip: bubble }, [318, 124], [173, 82]],
    ['提案の文が 2 行', { below: plan(2) }, [330, 144], [205, 82]],
    ['提案の文が 2 行と吹き出し', { below: plan(2), footerTip: bubble }, [294, 124], [149, 82]],
    ['計測中', { running: true }, [330, 188], [267, 82]],
    ['計測中の吹き出し', { running: true, footerTip: bubble }, [330, 188], [267, 82]],
  ])('%s は、送らずに収まり、円と下の面が重ならない', (_, scene, onLarge, onSmall) => {
    for (const [screen, [diameter, top]] of [[large, onLarge], [small, onSmall]] as const) {
      const placed = arrange(screen, scene);
      expect(placed).toMatchObject({ diameter, top });
      expect(placed.clear).toBeGreaterThanOrEqual(0);
    }
  });

  it.each<[string, Scene, [number, number], [number, number]]>([
    ['文も吹き出しもない用意', {}, [330, 234], [330, 83]],
    ['目安の文の用意', { below: guide }, [330, 211], [299, 82]],
    ['初めての用意（数字の吹き出しと目安の文）', { below: bubble + guide }, [330, 171], [243, 82]],
    ['初めての用意（開始の吹き出しと目安の文）', { below: guide, footerTip: bubble }, [330, 171], [243, 82]],
    ['計測中', { running: true }, [330, 234], [330, 83]],
    ['計測中の吹き出し', { running: true, footerTip: bubble }, [330, 198], [281, 82]],
  ])('条件が 1 段の%s は、送らずに収まり、円と下の面が重ならない', (_, scene, onLarge, onSmall) => {
    for (const [screen, [diameter, top]] of [[large, onLarge], [small, onSmall]] as const) {
      const placed = arrange(screen, { ...scene, rows: 1 });
      expect(placed).toMatchObject({ diameter, top });
      expect(placed.clear).toBeGreaterThanOrEqual(0);
    }
  });

  it('下に加わるものが多くても、円は読める大きさより小さくしない', () => {
    expect(timerLayout({ ...small, extra: 300 }).diameter).toBe(125);
  });
});
