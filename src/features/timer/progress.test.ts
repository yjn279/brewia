import type { Pour } from '@/domain/types';
import { arcShape, pourDots, timerRing } from './progress';

const pour = (start: number, end: number | null, water: number | null = null): Pour => ({ start, end, water });
const plan = [pour(0, 15, 60), pour(45, 60, 120), pour(90, 105, 180), pour(130, 145, 240), pour(165, 180, 300)];
const at = (seconds: number) => seconds * 1000;

describe('輪', () => {
  it('注いでいる間は、記録の注ぎ始めから予定の注ぎ終わりへ満ち、その投の累計を目安にする', () => {
    expect(timerRing([pour(0, null)], plan, at(0))).toEqual({ phase: 'pour', arc: { from: 0, to: 0 }, water: 60 });
    expect(timerRing([pour(0, 15, 60), pour(45, null)], plan, at(48))).toEqual({ phase: 'pour', arc: { from: 0, to: 0.2 }, water: 120 });
  });

  it('待っている間は、記録の注ぎ終わりから次の予定の注ぎ始めへ減り、次の投の累計を目安にする', () => {
    expect(timerRing([pour(0, 15, 60)], plan, at(15))).toEqual({ phase: 'wait', arc: { from: 0, to: 1 }, water: 120 });
    expect(timerRing([pour(0, 15, 60)], plan, at(30))).toEqual({ phase: 'wait', arc: { from: 0.5, to: 1 }, water: 120 });
  });

  it('予定より早く押しても、注ぐか待つかと起点は、押した記録で決まる', () => {
    expect(timerRing([pour(0, 10, 60)], plan, at(10))).toEqual({ phase: 'wait', arc: { from: 0, to: 1 }, water: 120 });
    expect(timerRing([pour(0, 15, 60), pour(35, null)], plan, at(40)).arc).toEqual({ from: 0, to: 0.2 });
  });

  it('予定を過ぎたら、注ぐ間は満ちたまま、待つ間は空のままにする', () => {
    expect(timerRing([pour(0, null)], plan, at(40)).arc).toEqual({ from: 0, to: 1 });
    expect(timerRing([pour(0, 15, 60)], plan, at(70)).arc).toEqual({ from: 1, to: 1 });
  });

  it('行き先の予定より遅く押しても、注ぐ間は満ち、待つ間は空にする', () => {
    expect(timerRing([pour(0, 15, 60), pour(70, null)], plan, at(70)).arc).toEqual({ from: 0, to: 1 });
    expect(timerRing([pour(0, 50, 60)], plan, at(50)).arc).toEqual({ from: 1, to: 1 });
    expect(timerRing([pour(0, null)], [pour(0, 0, 60)], at(0)).arc).toEqual({ from: 0, to: 1 });
  });

  it('丸めた記録が経過時間より先でも、記録の時点の線にする', () => {
    expect(timerRing([pour(0, 15, 60), pour(50, null)], plan, at(48)).arc).toEqual({ from: 0, to: 0 });
    expect(timerRing([pour(0, 15, 60)], plan, at(13)).arc).toEqual({ from: 0, to: 1 });
    expect(timerRing([pour(5, null)], [], at(3)).arc).toEqual({ from: 0, to: 0 });
  });

  it('予定がなければ、注ぎ始めと注ぎ終わりから 60 秒で 1 周し、目安はない', () => {
    expect(timerRing([pour(0, null)], [], at(18))).toEqual({ phase: 'pour', arc: { from: 0, to: 0.3 }, water: null });
    expect(timerRing([pour(0, null)], [], at(60)).arc).toEqual({ from: 0, to: 0 });
    expect(timerRing([pour(0, null)], [], at(78)).arc).toEqual({ from: 0, to: 0.3 });
    expect(timerRing([pour(0, 20)], [], at(35))).toEqual({ phase: 'wait', arc: { from: 0, to: 0.25 }, water: null });
  });

  it('注ぎ終わりの予定がなければ次の注ぎ始めへ向け、どちらもなければ 60 秒で 1 周する', () => {
    const open = [pour(0, null, 60), pour(40, null, null)];
    expect(timerRing([pour(0, null)], open, at(10)).arc).toEqual({ from: 0, to: 0.25 });
    expect(timerRing([pour(0, 15), pour(40, null)], open, at(55))).toEqual({ phase: 'pour', arc: { from: 0, to: 0.25 }, water: null });
  });

  it('次の注ぎ始めの予定がなければ、待つ間の線を出さない', () => {
    expect(timerRing(plan, plan, at(200))).toEqual({ phase: 'wait', arc: null, water: null });
  });

  it('予定より多く注いだ投は、注ぐ間は 60 秒で 1 周し、待つ間は線と目安を出さない', () => {
    expect(timerRing([...plan, pour(200, null)], plan, at(215))).toEqual({ phase: 'pour', arc: { from: 0, to: 0.25 }, water: null });
    expect(timerRing([...plan, pour(200, 210)], plan, at(215))).toEqual({ phase: 'wait', arc: null, water: null });
  });

  it('投目がなければ例外にする', () => {
    expect(() => timerRing([], plan, 0)).toThrow(RangeError);
  });
});

describe('投目の丸', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])('予定が %i 投なら、始める前はすべてこれからの投', (count) => {
    const planned = Array.from({ length: count }, (_, index) => pour(index * 30, index * 30 + 10));
    expect(pourDots([], planned)).toEqual(Array(count).fill('upcoming'));
    expect(pourDots(planned, planned)).toEqual(Array(count).fill('done'));
    expect(pourDots([pour(0, null)], planned)).toEqual(['current', ...Array(count - 1).fill('upcoming')]);
  });

  it('いまの投は、注いでいる間も待っている間も、最後に注ぎ始めた投', () => {
    const third = ['done', 'done', 'current', 'upcoming', 'upcoming'];
    expect(pourDots([plan[0], plan[1], pour(90, null)], plan)).toEqual(third);
    expect(pourDots(plan.slice(0, 3), plan)).toEqual(third);
  });

  it('予定より多く注いだら丸を足し、注いでいる間はその投が長い丸、注ぎ終えたらすべて済み', () => {
    expect(pourDots([...plan, pour(200, null)], plan)).toEqual([...Array(5).fill('done'), 'current']);
    expect(pourDots([...plan, pour(200, 210)], plan)).toEqual(Array(6).fill('done'));
  });

  it('予定がなければ、注いだ数だけ並び、最後の投が長い丸', () => {
    expect(pourDots([], [])).toEqual([]);
    expect(pourDots([pour(0, 15), pour(45, null)], [])).toEqual(['done', 'current']);
    expect(pourDots([pour(0, 15), pour(45, 60)], [])).toEqual(['done', 'current']);
  });
});

describe('輪の線の形', () => {
  it('半周までは 1 つ目の角度だけ、超えた分は 2 つ目の角度にする', () => {
    expect(arcShape({ from: 0, to: 0.25 }, 100, 10)).toMatchObject({ turn: 0, first: 90, second: 0 });
    expect(arcShape({ from: 0, to: 0.75 }, 100, 10)).toMatchObject({ turn: 0, first: 180, second: 90 });
    expect(arcShape({ from: 0.5, to: 1 }, 100, 10)).toMatchObject({ turn: 180, first: 180, second: 0 });
  });

  it('両端の丸は、線の中心の円の上に、真上から時計回りに置く', () => {
    const [start, end] = arcShape({ from: 0, to: 0.25 }, 100, 10).caps;
    expect(start.x).toBeCloseTo(50);
    expect(start.y).toBeCloseTo(5);
    expect(end.x).toBeCloseTo(95);
    expect(end.y).toBeCloseTo(50);
  });

  it('半周を超える線だけ、始点から 180 度の切り口にも丸を置く', () => {
    expect(arcShape({ from: 0, to: 0.5 }, 100, 10).caps).toHaveLength(2);
    const { caps } = arcShape({ from: 0.25, to: 1 }, 100, 10);
    expect(caps).toHaveLength(3);
    expect(caps[2].x).toBeCloseTo(5);
    expect(caps[2].y).toBeCloseTo(50);
  });
});
