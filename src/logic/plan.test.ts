import type { Pour } from '@/domain/types';
import { planPours, spokenPlan } from './plan';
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
