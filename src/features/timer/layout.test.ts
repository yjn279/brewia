import { timerLayout } from './layout';

const large = { width: 402, height: 874, top: 62, bottom: 34 };
const small = { width: 375, height: 667, top: 20, bottom: 0 };
// 条件の下の 2 行の文（24 pt × 2）と、条件の面との間の 14 pt。
const twoLines = 48 + 14;

describe('用意と計測中の並び', () => {
  it.each([
    ['402×874', large, 0, 330, 188],
    ['375×667', small, 0, 267, 82],
    ['375×667 で条件の下の文が 2 行', small, twoLines, 205, 82],
  ])('%s', (_, screen, extra, diameter, top) => {
    expect(timerLayout({ ...screen, extra })).toMatchObject({ diameter, top });
  });

  it('下に加わるものが多くても、円は読める大きさより小さくしない', () => {
    expect(timerLayout({ ...small, extra: 300 }).diameter).toBe(200);
  });
});
