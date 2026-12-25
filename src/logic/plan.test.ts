import type { Pour } from '@/domain/types';
import { adjustPours, planPours, pourCurve, spokenPlan } from './plan';
import { pourIssue } from './pours';

const plan = (...waters: (number | null)[]): Pour[] => waters.map((water, index) => ({ start: index * 45, end: index * 45 + 15, water }));
const watersOf = (pours: readonly Pour[]) => pours.map(({ water }) => water);

describe('planPours', () => {
  it('累計湯量を湯量と同じ割合で変え、5 g 単位に丸め、湯量と同じだった値はいまの湯量に合わせる。時刻は変えない', () => {
    const base = plan(60, 150, 250);
    expect(watersOf(planPours(base, 250, 300))).toEqual([70, 180, 300]);
    expect(watersOf(planPours(base, 250, 233))).toEqual([55, 140, 233]);
    expect(planPours(base, 250, 300).map(({ start, end }) => [start, end])).toEqual([[0, 15], [45, 60], [90, 105]]);
  });
  it('湯量を変えて元に戻すと、5 g に乗らない値も元の値になる', () => {
    const base = plan(63, 152, 250);
    expect(planPours(base, 250, 250)).toEqual(base);
    expect(watersOf(planPours(base, 250, 200))).toEqual([50, 120, 200]);
    expect(base).toEqual(plan(63, 152, 250));
  });
  it('どちらかの湯量が未入力なら割合を変えない。いまの湯量を超える値は、いまの湯量にする', () => {
    const base = plan(63, 150, 250);
    expect(planPours(base, null, null)).toEqual(base);
    expect(planPours(base, 250, null)).toEqual(base);
    expect(planPours(base, null, 300)).toEqual(base);
    expect(watersOf(planPours(base, null, 200))).toEqual([63, 150, 200]);
  });
  it('未入力の累計湯量は、未入力のままにする', () => {
    expect(watersOf(planPours(plan(null, 125, null), 250, 200))).toEqual([null, 100, null]);
  });
  it('どの湯量に合わせても、投目の並びの規則を満たす', () => {
    const base = plan(1, 2, 60, 61, 62, 249, 250, 250);
    for (let to = 1; to <= 1000; to += 1) {
      const scaled = planPours(base, 250, to);
      expect([to, pourIssue(scaled, to)]).toEqual([to, null]);
      expect(scaled.at(-1)?.water).toBe(to);
    }
  });
});

describe('spokenPlan', () => {
  const base = plan(60, 150);
  it('次に押すのが注ぎ始めか注ぎ終わりかで、その予定の時刻と累計湯量を告げる', () => {
    expect(spokenPlan([{ start: 0, end: null, water: null }], base)).toBe('15 秒、累計 60 グラムまで');
    expect(spokenPlan([{ start: 0, end: 15, water: 60 }], base)).toBe('45 秒、累計 150 グラムまで');
    expect(spokenPlan([{ start: 0, end: 15, water: 60 }, { start: 45, end: null, water: null }], base)).toBe('1 分 0 秒、累計 150 グラムまで');
  });
  it('予定がないか、予定より多く注ぐときは何も告げない。未入力のところは省く', () => {
    expect(spokenPlan([{ start: 0, end: null, water: null }], [])).toBeUndefined();
    expect(spokenPlan([{ start: 0, end: 15, water: 60 }, { start: 45, end: 60, water: 150 }], base)).toBeUndefined();
    expect(spokenPlan([{ start: 0, end: null, water: null }], [{ start: 0, end: null, water: 60 }])).toBe('累計 60 グラムまで');
    expect(spokenPlan([{ start: 0, end: null, water: null }], [{ start: 0, end: null, water: null }])).toBeUndefined();
  });
});

describe('時刻と累計湯量を正規化した注湯', () => {
  it('定速、蒸らし、連続した速度変更を同じ折れ線にし、休止も含めて一律に伸ばす', () => {
    expect(pourCurve(plan(200), 200)?.segments).toEqual([{ start: 0, end: 1, water: 1 }]);
    const pours = [{ start: 0, end: 10, water: 30 }, { start: 30, end: 50, water: 80 }, { start: 50, end: 100, water: 200 }];
    const curve = pourCurve(pours, 200)!;
    expect(curve.segments).toEqual([
      { start: 0, end: 0.1, water: 0.15 }, { start: 0.3, end: 0.5, water: 0.4 }, { start: 0.5, end: 1, water: 1 },
    ]);
    expect(adjustPours(curve, 150, 200, 0)).toEqual([
      { start: 0, end: 15, water: 30 }, { start: 45, end: 75, water: 80 }, { start: 75, end: 150, water: 200 },
    ]);
    expect(watersOf(adjustPours(curve, 100, 200, -5)!)).toEqual([25, 75, 200]);
    expect(adjustPours(curve, 100, 200, 0)).toEqual(pours);
    expect(adjustPours(curve, 100, 192.5, 0)?.at(-1)?.water).toBe(192.5);
  });

  it('4:6 の 5 投は 1、2 投目の間で移し、総湯量を変えたときも前半 4 割を保つ', () => {
    const pours = plan(45, 100, 150, 200, 250);
    const curve = pourCurve(pours, 250)!;
    expect(adjustPours(curve, curve.seconds, 250, 5)).toEqual(plan(50, 100, 150, 200, 250));
    expect(adjustPours(curve, curve.seconds, 245, -5)).toEqual(plan(39, 98, 147, 196, 245));
    expect(pours).toEqual(plan(45, 100, 150, 200, 250));
  });

  it('不完全、重複、逆行、非有限、注湯や休止が消える案を使わない', () => {
    for (const pours of [[], plan(10, null, 200), plan(20, 20, 200), plan(190), plan(NaN, 200),
      [{ start: 0, end: null, water: 200 }], [{ start: 1, end: 1, water: 200 }], [{ start: 1, end: 0, water: 200 }]]) {
      expect(pourCurve(pours, 200)).toBeNull();
    }
    const curve = pourCurve([{ start: 0, end: 10, water: 5 }, { start: 11, end: 100, water: 200 }], 200)!;
    expect(adjustPours(curve, 90, 200, 0)).toBeNull();
    expect(adjustPours(curve, 100, 200, -5)).toBeNull();
    expect(adjustPours(curve, 6000, 200, 0)).toBeNull();
  });
});
