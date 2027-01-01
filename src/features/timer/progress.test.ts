import type { Pour } from '@/domain/types';
import { arcShape, dotSizes, pourCount, pourDots, timerRing } from './progress';

const pour = (start: number, end: number | null, water: number | null = null): Pour => ({ start, end, water });
const plan = [pour(0, 15, 60), pour(45, 60, 120), pour(90, 105, 180), pour(130, 145, 240), pour(165, 180, 300)];
const at = (seconds: number) => seconds * 1000;

describe('輪', () => {
  it('注いでいる間は、記録の注ぎ始めから予定の注ぎ終わりへ満ち、その投の累計を目安にする', () => {
    expect(timerRing([pour(0, null)], plan, at(0))).toEqual({ phase: 'pour', arc: 0, water: 60 });
    expect(timerRing([pour(0, 15, 60), pour(45, null)], plan, at(48))).toEqual({ phase: 'pour', arc: 0.2, water: 120 });
  });

  it('待っている間は、記録の注ぎ終わりから次の予定の注ぎ始めへ満ち、次の投の累計を目安にする', () => {
    expect(timerRing([pour(0, 15, 60)], plan, at(15))).toEqual({ phase: 'wait', arc: 0, water: 120 });
    expect(timerRing([pour(0, 15, 60)], plan, at(30))).toEqual({ phase: 'wait', arc: 0.5, water: 120 });
  });

  it('予定を過ぎたら、注ぐ間も待つ間も満ちたままにする', () => {
    expect(timerRing([pour(0, null)], plan, at(40)).arc).toBe(1);
    expect(timerRing([pour(0, 15, 60)], plan, at(70)).arc).toBe(1);
  });

  it('丸めた記録が経過時間より先でも、記録の時点の線にする', () => {
    expect(timerRing([pour(0, 15, 60), pour(50, null)], plan, at(48)).arc).toBe(0);
    expect(timerRing([pour(0, 15, 60)], plan, at(13)).arc).toBe(0);
    expect(timerRing([pour(5, null)], [], at(3)).arc).toBe(0);
  });

  it('予定がなければ、注ぎ始めと注ぎ終わりから 60 秒で 1 周し、目安はない', () => {
    expect(timerRing([pour(0, null)], [], at(18))).toEqual({ phase: 'pour', arc: 0.3, water: null });
    expect(timerRing([pour(0, null)], [], at(60)).arc).toBe(0);
    expect(timerRing([pour(0, null)], [], at(78)).arc).toBe(0.3);
    expect(timerRing([pour(0, 20)], [], at(35))).toEqual({ phase: 'wait', arc: 0.25, water: null });
  });

  it('注ぎ終わりの予定がなければ次の注ぎ始めへ向け、どちらもなければ 60 秒で 1 周する', () => {
    const open = [pour(0, null, 60), pour(40, null, null)];
    expect(timerRing([pour(0, null)], open, at(10)).arc).toBe(0.25);
    expect(timerRing([pour(0, 15), pour(40, null)], open, at(55))).toEqual({ phase: 'pour', arc: 0.25, water: null });
  });

  it('次の注ぎ始めの予定がなければ、待つ間の線を出さない', () => {
    expect(timerRing(plan, plan, at(200))).toEqual({ phase: 'wait', arc: null, water: null });
  });

  it('予定より多く注いだ投は、注ぐ間は 60 秒で 1 周し、待つ間は線と目安を出さない', () => {
    expect(timerRing([...plan, pour(200, null)], plan, at(215))).toEqual({ phase: 'pour', arc: 0.25, water: null });
    expect(timerRing([...plan, pour(200, 210)], plan, at(215))).toEqual({ phase: 'wait', arc: null, water: null });
  });

  it('投目がなければ例外にする', () => {
    expect(() => timerRing([], plan, 0)).toThrow(RangeError);
  });
});

describe('投の数', () => {
  it('用意では、予定があれば投の数を出し、なければ出さない', () => {
    expect(pourCount([], plan)).toEqual({ text: '5 投', spoken: '5 投' });
    expect(pourCount([], [])).toBeNull();
  });

  it('計測中は、最後に注ぎ始めた投と全部の数を出し、待つ間も変わらない', () => {
    const third = { text: '3 / 5 投目', spoken: '5 投のうち 3 投目' };
    expect(pourCount([plan[0], plan[1], pour(90, null)], plan)).toEqual(third);
    expect(pourCount(plan.slice(0, 3), plan)).toEqual(third);
  });

  it('予定より多く注いだら、全部の数も増える', () => {
    expect(pourCount([...plan, pour(200, null)], plan)?.text).toBe('6 / 6 投目');
  });

  it('予定がなければ、いまの投だけを出す', () => {
    expect(pourCount([pour(0, 15), pour(45, null)], [])).toEqual({ text: '2 投目', spoken: '2 投目' });
  });
});

describe('投目の印', () => {
  it('予定がなければ、印はない', () => {
    expect(pourDots([pour(0, 15), pour(45, null)], [])).toEqual([]);
  });

  it('いまの投は、注いでいる間も待っている間も、最後に注ぎ始めた投', () => {
    const third = ['done', 'done', 'current', 'upcoming', 'upcoming'];
    expect(pourDots([plan[0], plan[1], pour(90, null)], plan)).toEqual(third);
    expect(pourDots(plan.slice(0, 3), plan)).toEqual(third);
  });

  it('予定の投をすべて注ぎ終えたら、全部が済み', () => {
    expect(pourDots(plan, plan)).toEqual(Array(5).fill('done'));
  });

  it('予定より多く注いだら印を足し、注いでいる間はその投がいまの投、注ぎ終えたら全部が済み', () => {
    expect(pourDots([...plan, pour(200, null)], plan)).toEqual([...Array(5).fill('done'), 'current']);
    expect(pourDots([...plan, pour(200, 210)], plan)).toEqual(Array(6).fill('done'));
  });

  it('30 投でも幅に収まり、丸と間が見える大きさを保つ', () => {
    const full = { dot: 8, current: 24, gap: 8 };
    expect(dotSizes(5, 247, full)).toEqual(full);
    const { dot, current, gap } = dotSizes(30, 247, full);
    expect(29 * dot + current + 29 * gap).toBeLessThanOrEqual(247.001);
    expect(dot).toBeGreaterThanOrEqual(3);
    expect(gap).toBeGreaterThanOrEqual(2);
  });
});

describe('輪の線の形', () => {
  it('半周までは 1 つ目の角度だけ、超えた分は 2 つ目の角度にする', () => {
    expect(arcShape(0.25)).toMatchObject({ first: 90, second: 0 });
    expect(arcShape(0.75)).toMatchObject({ first: 180, second: 90 });
  });

  it('丸は、線の両端と、半周を超える線だけ 180 度の切り口に置く', () => {
    expect(arcShape(0.5).caps).toEqual([0, 180]);
    expect(arcShape(0.75).caps).toEqual([0, 270, 180]);
  });
});
