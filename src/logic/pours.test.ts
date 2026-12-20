import type { Pour } from '@/domain/types';
import { advancePours, assertPours, closePours, FIRST_POUR, nextPourStep, pourIssue } from './pours';

const pour = (start: number, end: number | null = null, water: number | null = null): Pour => ({ start, end, water });

describe('投目の進み方', () => {
  const startedAt = 10_000;
  it('開始は 1 投目の注ぎ始め（0 秒）で、次は 1 投目の注ぎ終わり', () => {
    expect(FIRST_POUR).toEqual(pour(0));
    expect(nextPourStep([FIRST_POUR])).toEqual({ number: 1, phase: 'end' });
  });
  it('押すたびに注ぎ終わり → 次の注ぎ始め → 注ぎ終わりと交互に進む', () => {
    const one = advancePours([FIRST_POUR], startedAt, startedAt + 20_400);
    expect(one).toEqual([pour(0, 20)]);
    expect(nextPourStep(one)).toEqual({ number: 2, phase: 'start' });
    const two = advancePours(one, startedAt, startedAt + 45_000);
    expect(two).toEqual([pour(0, 20), pour(45)]);
    expect(nextPourStep(two)).toEqual({ number: 2, phase: 'end' });
    const three = advancePours(two, startedAt, startedAt + 70_999);
    expect(three).toEqual([pour(0, 20), pour(45, 70)]);
    expect(nextPourStep(three)).toEqual({ number: 3, phase: 'start' });
  });
  it('投目がなければ（版 0 から移した計測）次は 1 投目の注ぎ始め', () => {
    expect(nextPourStep([])).toEqual({ number: 1, phase: 'start' });
    expect(advancePours([], startedAt, startedAt + 3_000)).toEqual([pour(3)]);
  });
  it('元の並びを変えない', () => {
    const pours = [pour(0)];
    advancePours(pours, startedAt, startedAt + 5_000);
    expect(pours).toEqual([pour(0)]);
  });
  it('同じ秒に何度押しても、保存できる並びになる', () => {
    let pours: Pour[] = [FIRST_POUR];
    for (const ms of [100, 300, 600]) pours = advancePours(pours, startedAt, startedAt + ms);
    expect(pours).toEqual([pour(0, 0), pour(0, 0)]);
    expect(pourIssue(closePours(pours, startedAt, startedAt + 900), null)).toBeNull();
  });
  it('終了時、注いでいる投目の注ぎ終わりを終了の時刻（総抽出時間と同じ秒）にする', () => {
    expect(closePours([pour(0, 20), pour(45)], startedAt, startedAt + 150_600)).toEqual([pour(0, 20), pour(45, 151)]);
  });
  it('終了時、注ぎ終えていれば並びはそのまま', () => {
    expect(closePours([pour(0, 20)], startedAt, startedAt + 150_000)).toEqual([pour(0, 20)]);
    expect(closePours([], startedAt, startedAt + 150_000)).toEqual([]);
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
  it.each([
    ['注ぎ始めが減る', [pour(30), pour(20)], null, 1, '注ぎ始めの誤り', '2 投目の注ぎ始めは、前の投目の注ぎ始め以降の 0 以上の整数の秒にしてください。'],
    ['注ぎ始めが負', [pour(-1)], null, 0, '注ぎ始めの誤り', '1 投目の注ぎ始めは、前の投目の注ぎ始め以降の 0 以上の整数の秒にしてください。'],
    ['注ぎ始めが整数でない', [pour(1.5)], null, 0, '注ぎ始めの誤り', '1 投目の注ぎ始めは、前の投目の注ぎ始め以降の 0 以上の整数の秒にしてください。'],
    ['注ぎ終わりが注ぎ始めより前', [pour(30, 20)], null, 0, '注ぎ終わりの誤り', '1 投目の注ぎ終わりは、注ぎ始め以降の整数の秒にしてください。'],
    ['累計湯量が減る', [pour(0, 10, 100), pour(20, 30, null), pour(40, 50, 90)], null, 2, '前の投目以上', '3 投目の累計湯量を、前の投目の累計湯量以上にしてください。'],
    ['累計湯量が 0', [pour(0, 10, 0)], null, 0, '0 より大きい数', '1 投目の累計湯量は 0 より大きい数で入力してください。'],
    ['累計湯量が湯量より多い', [pour(0, 10, 260)], 250, 0, '湯量以下', '1 投目の累計湯量を、湯量以下にしてください。'],
  ] as const)('%s は拒否し、画面の語句と読み上げの全文を返す', (_, pours, waterWeight, index, text, spoken) => {
    expect(pourIssue(pours, waterWeight)).toEqual({ index, text, spoken });
    expect(() => assertPours(pours, waterWeight)).toThrow(new RangeError(spoken));
  });
});
