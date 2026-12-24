import type { Pour } from '@/domain/types';
import { advancePours, assertPours, closePours, FIRST_POUR, nextPourStep, POUR_STEP_SEC, pourIssue, pourSeconds, spokenPour } from './pours';
import { durationSeconds } from './timer';

const pour = (start: number, end: number | null = null, water: number | null = null): Pour => ({ start, end, water });

describe('投目の秒の丸め', () => {
  const startedAt = 10_000;
  it('刻みは 5 秒', () => {
    expect(POUR_STEP_SEC).toBe(5);
  });
  it.each([
    [0, 0], [2_499, 0], [2_500, 5], [7_499, 5], [7_500, 10], [12_400, 10], [150_600, 150], [152_500, 155],
  ])('開始から %i ミリ秒は %i 秒（最も近い 5 秒、中間は切り上げ）', (ms, seconds) => {
    expect(pourSeconds(startedAt, startedAt + ms)).toBe(seconds);
  });
  it('時計が戻っていれば例外', () => {
    expect(() => pourSeconds(startedAt, startedAt - 1)).toThrow(RangeError);
  });
});

describe('投目の進み方', () => {
  const startedAt = 10_000;
  const press = (pours: Pour[], msList: number[]) => msList.reduce((acc, ms) => advancePours(acc, startedAt, startedAt + ms), pours);
  it('開始は 1 投目の注ぎ始め（0 秒）で、次は 1 投目の注ぎ終わり', () => {
    expect(FIRST_POUR).toEqual(pour(0));
    expect(nextPourStep([FIRST_POUR])).toEqual({ number: 1, phase: 'end' });
  });
  it('押すたびに注ぎ終わり → 次の注ぎ始め → 注ぎ終わりと交互に進み、秒は最も近い 5 秒になる', () => {
    const one = advancePours([FIRST_POUR], startedAt, startedAt + 20_400);
    expect(one).toEqual([pour(0, 20)]);
    expect(nextPourStep(one)).toEqual({ number: 2, phase: 'start' });
    const two = advancePours(one, startedAt, startedAt + 43_000);
    expect(two).toEqual([pour(0, 20), pour(45)]);
    expect(nextPourStep(two)).toEqual({ number: 2, phase: 'end' });
    const three = advancePours(two, startedAt, startedAt + 72_499);
    expect(three).toEqual([pour(0, 20), pour(45, 70)]);
    expect(nextPourStep(three)).toEqual({ number: 3, phase: 'start' });
  });
  it('投目がなければ（版 0 から移した計測）次は 1 投目の注ぎ始め', () => {
    expect(nextPourStep([])).toEqual({ number: 1, phase: 'start' });
    expect(advancePours([], startedAt, startedAt + 3_000)).toEqual([pour(5)]);
  });
  it('元の並びを変えない', () => {
    const pours = [pour(0)];
    advancePours(pours, startedAt, startedAt + 5_000);
    expect(pours).toEqual([pour(0)]);
  });
  it.each([
    ['同じ 5 秒の中で続けて押す', [100, 300, 600], 900, [pour(0, 0), pour(0, 0)]],
    ['境目をまたいで注ぎ始めと注ぎ終わりを押す', [2_400, 2_600], 2_700, [pour(0, 0), pour(5, 5)]],
    ['注ぎ終わりが切り上がり、次の注ぎ始めが同じ秒になる', [7_400, 7_500, 9_900], 12_000, [pour(0, 5), pour(10, 10)]],
    ['終了が最後の押下と同じ 5 秒の中', [20_000, 31_000], 32_000, [pour(0, 20), pour(30, 30)]],
  ] as const)('%s場合も、保存できる並びになる', (_, msList, endedMs, expected) => {
    const pours = closePours(press([FIRST_POUR], [...msList]), startedAt, startedAt + endedMs);
    expect(pours).toEqual(expected);
    expect(pourIssue(pours, null)).toBeNull();
  });
  it('終了時、注いでいる投目の注ぎ終わりを、終了の時刻を最も近い 5 秒にした秒にする（総抽出時間は丸めない）', () => {
    expect(closePours([pour(0, 20), pour(45)], startedAt, startedAt + 150_600)).toEqual([pour(0, 20), pour(45, 150)]);
    expect(durationSeconds(startedAt, startedAt + 150_600)).toBe(151);
    expect(closePours([pour(0)], startedAt, startedAt + 28_600)).toEqual([pour(0, 30)]);
    expect(durationSeconds(startedAt, startedAt + 28_600)).toBe(29);
  });
  it('終了時、注ぎ終えていれば並びはそのまま', () => {
    expect(closePours([pour(0, 20)], startedAt, startedAt + 150_000)).toEqual([pour(0, 20)]);
    expect(closePours([], startedAt, startedAt + 150_000)).toEqual([]);
  });
  it('予定があれば、注ぎ終えた時点で、その投目の累計湯量に予定の値を入れる。予定が未入力か、予定より多い投目は未入力のまま', () => {
    const plan = [pour(0, 15, 60), pour(45, 60, null), pour(90, 105, 250)];
    const one = advancePours([FIRST_POUR], startedAt, startedAt + 20_000, plan);
    expect(one).toEqual([pour(0, 20, 60)]);
    const two = advancePours(one, startedAt, startedAt + 50_000, plan);
    expect(two).toEqual([pour(0, 20, 60), pour(50)]);
    const three = advancePours(advancePours(two, startedAt, startedAt + 60_000, plan), startedAt, startedAt + 90_000, plan);
    expect(three).toEqual([pour(0, 20, 60), pour(50, 60), pour(90)]);
    expect(closePours(three, startedAt, startedAt + 100_000, plan)).toEqual([pour(0, 20, 60), pour(50, 60), pour(90, 100, 250)]);
    expect(closePours([...plan, pour(130)], startedAt, startedAt + 140_000, plan)).toEqual([...plan, pour(130, 140)]);
  });
  it('保存済みの 5 秒の倍数でない秒は、そのまま検査を通る', () => {
    expect(pourIssue([pour(0, 11), pour(23, 151)], null)).toBeNull();
  });
  it('時計が戻っていれば例外', () => {
    expect(() => advancePours([FIRST_POUR], startedAt, startedAt - 1)).toThrow(RangeError);
    expect(() => closePours([FIRST_POUR], startedAt, startedAt - 1)).toThrow(RangeError);
  });
});

describe('投目の並びの検査', () => {
  it('正しい並びは誤りなし（未記録の注ぎ終わりと累計湯量を許す）', () => {
    expect(pourIssue([], null)).toBeNull();
    expect(pourIssue([pour(0, 20, 50), pour(45, null, null), pour(60, 80, 250)], 250)).toBeNull();
    expect(pourIssue([pour(0, 0, 50), pour(0, 10, 50)], null)).toBeNull();
  });
  it('前の投目の注ぎ終わりと同じ秒に注ぎ始めるのは許し、注ぎ終わりが未記録なら注ぎ始めと比べる', () => {
    expect(pourIssue([pour(0, 20), pour(20, 30)], null)).toBeNull();
    expect(pourIssue([pour(0, null), pour(5, null)], null)).toBeNull();
  });
  it.each([
    ['注ぎ始めが減る', [pour(30), pour(20)], null, 1, 'start', '2 投目の注ぎ始めは、前の投目の注ぎ始め以降の 0 以上の整数の秒にしてください。'],
    ['注ぎ始めが負', [pour(-1)], null, 0, 'start', '1 投目の注ぎ始めは、前の投目の注ぎ始め以降の 0 以上の整数の秒にしてください。'],
    ['注ぎ始めが整数でない', [pour(1.5)], null, 0, 'start', '1 投目の注ぎ始めは、前の投目の注ぎ始め以降の 0 以上の整数の秒にしてください。'],
    ['注ぎ始めが前の投目の注ぎ終わりより前', [pour(0, 30), pour(25, 40)], null, 1, 'start', '2 投目の注ぎ始めを、前の投目の注ぎ終わり以降にしてください。'],
    ['注ぎ終わりが注ぎ始めより前', [pour(30, 20)], null, 0, 'end', '1 投目の注ぎ終わりは、注ぎ始め以降の整数の秒にしてください。'],
    ['累計湯量が減る', [pour(0, 10, 100), pour(20, 30, null), pour(40, 50, 90)], null, 2, 'water', '3 投目の累計湯量を、前の投目の累計湯量以上にしてください。'],
    ['累計湯量が 0', [pour(0, 10, 0)], null, 0, 'water', '1 投目の累計湯量は 0 より大きい数で入力してください。'],
    ['累計湯量が湯量より多い', [pour(0, 10, 260)], 250, 0, 'water', '1 投目の累計湯量を、湯量以下にしてください。'],
  ] as const)('%s は拒否し、どの数字の誤りかと、読み上げる理由を返す', (_, pours, waterWeight, index, field, spoken) => {
    expect(pourIssue(pours, waterWeight)).toEqual({ index, field, spoken });
    expect(() => assertPours(pours, waterWeight)).toThrow(new RangeError(spoken));
  });
  it('時刻を確かめないときは、時刻の誤りを通し、累計湯量の誤りだけを返す', () => {
    const reversed = [pour(0, 30, 50), pour(25, 20, 100)];
    expect(pourIssue(reversed, 250)).toMatchObject({ index: 1, field: 'start' });
    expect(pourIssue(reversed, 250, false)).toBeNull();
    expect(pourIssue(reversed, 80, false)).toMatchObject({ index: 1, field: 'water' });
    expect(() => assertPours(reversed, 250, false)).not.toThrow();
  });
});

describe('投目の読み上げ', () => {
  it.each([
    [pour(0, 20), '0:00 から 0:20'], [pour(65), '1:05 から'], [pour(30, 90, 150.5), '0:30 から 1:30、累計 150.5 g'],
  ])('%j', (item, spoken) => {
    expect(spokenPour(item)).toBe(spoken);
  });
});
