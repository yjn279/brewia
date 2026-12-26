import type { Pour } from '@/domain/types';
import { parseDirect, sanitizeDirect, dialCycle, dialPosition, dialSpan, dialSpecs, dialStarts, dialText, dialTick, dialValue, nearestMajor, pourEndStart, pourWaterStart, spokenDial, turnDial, type DialKind, type DialSpec } from './dial';
import { pourIssue } from './pours';

const kinds = Object.keys(dialSpecs) as DialKind[];

describe('目盛りの設定', () => {
  it.each([
    ['beanWeight', 0.5, 199], ['waterWeight', 5, 199], ['grind', 1, 500], ['waterTemp', 1, 99],
    ['duration', 1, 5999], ['pourTime', 5, 1199], ['pourWater', 1, 999],
  ] as const)('%s は %s おきで、端から端まで %i 目盛り', (kind, step, span) => {
    expect(dialSpecs[kind].step).toBe(step);
    expect(dialSpan(dialSpecs[kind])).toBe(span);
  });

  it.each(kinds)('%s の両端・太い目盛りとその半分が刻みに乗る', (kind) => {
    const { min, max, step, major } = dialSpecs[kind];
    for (const value of [min, max, major, major / 2]) expect(Number.isInteger(value / step)).toBe(true);
  });
});

describe('始まりの値', () => {
  it.each(Object.entries(dialStarts) as [keyof typeof dialStarts, number][])('%s の %s は、範囲の中の目盛りの値', (kind, start) => {
    expect(dialValue(dialSpecs[kind], dialPosition(dialSpecs[kind], start))).toBe(start);
  });

  it.each([
    [45, null, 75], [45, 90, 75], [45, 60, 60], [45, 45, 45],
    // 次の投目の注ぎ始めが前にある誤った並びでも、注ぎ始めより前にはしない。
    [45, 30, 45],
  ])('注ぎ始め %s 秒、次の注ぎ始め %s 秒なら、注ぎ終わりは %s 秒', (start, next, end) => {
    expect(pourEndStart(start, next)).toBe(end);
  });

  it.each<[string, (number | null)[], number, number | null, number]>([
    ['最後の投目は湯量', [60, 150, null], 2, 252, 252],
    ['1 投目だけでも湯量', [null], 0, 250, 250],
    ['途中は、前の投目から湯量までを等分した 5 g 単位', [null, null, null], 0, 250, 85],
    ['前の投目に入力があれば、そこから等分する', [60, null, null], 1, 250, 155],
    ['入力のない投目が前に続けば、その分も数えて等分する', [60, null, null, null], 2, 240, 180],
    ['後の投目に入力があれば、そこまでを等分する', [60, null, 150], 1, 250, 105],
    ['前と後の間が狭ければ、その間に収める', [61, null, 63], 1, 250, 61],
    ['湯量が未入力なら、湯量の始まりの値までとみなす', [null, null], 1, null, 250],
    ['湯量が前の投目より少なければ、前の投目と同じ', [60, 300, null], 2, 250, 300],
    ['湯量がごく少なくても 0 g にしない', [null, null, null, null], 0, 4, 1],
  ])('%s', (_, waters, index, waterWeight, expected) => {
    expect(pourWaterStart(waters, index, waterWeight)).toBe(expected);
  });

  it('前から順に入れると、投目の並びの規則を満たす', () => {
    for (const waterWeight of [4, 37, 250, 1000]) {
      const waters: (number | null)[] = Array.from({ length: 6 }, () => null);
      waters.forEach((_, index) => { waters[index] = pourWaterStart(waters, index, waterWeight); });
      const pours = waters.map((water): Pour => ({ start: 0, end: null, water }));
      expect(pourIssue(pours, waterWeight)).toBeNull();
      expect(waters.at(-1)).toBe(waterWeight);
    }
  });

  it('ない投目を拒否する', () => {
    expect(() => pourWaterStart([null], 1, 250)).toThrow(RangeError);
  });
});

describe('位置と値', () => {
  it.each(kinds)('%s のすべての目盛りで、位置 → 値 → 位置が元に戻り、値は刻みの倍数', (kind) => {
    const spec = dialSpecs[kind];
    for (let index = 0; index <= dialSpan(spec); index += 1) {
      const value = dialValue(spec, index);
      expect(dialPosition(spec, value)).toBe(index);
      expect(Number.isInteger(value / spec.step)).toBe(true);
    }
  });

  it('位置に最も近い目盛りの値になる', () => {
    expect(dialValue(dialSpecs.beanWeight, 29.4)).toBe(15);
    expect(dialValue(dialSpecs.beanWeight, 29.6)).toBe(15.5);
    expect(dialValue(dialSpecs.pourTime, 1.4)).toBe(5);
  });

  it('範囲の外の位置は端の値になる', () => {
    expect(dialValue(dialSpecs.waterWeight, -3)).toBe(5);
    expect(dialValue(dialSpecs.waterWeight, 5000)).toBe(1000);
  });

  it('刻みに乗らない値は目盛りの間の位置になる', () => {
    expect(dialPosition(dialSpecs.beanWeight, 15.3)).toBeCloseTo(29.6);
    expect(dialPosition(dialSpecs.pourTime, 7)).toBeCloseTo(1.4);
  });

  it('範囲の外の値は端の位置になる', () => {
    expect(dialPosition(dialSpecs.waterWeight, 1200)).toBe(199);
    expect(dialPosition(dialSpecs.beanWeight, 0.2)).toBe(0);
  });

  it('小数の刻みでも誤差を出さない', () => {
    const spec: DialSpec = { min: 0, max: 10, step: 0.1, major: 1, unit: 'グラム', direct: null };
    expect(dialValue(spec, 3)).toBe(0.3);
    expect(turnDial(spec, 0.2, 1)).toBe(0.3);
    expect(turnDial(spec, 0.3, -1)).toBe(0.2);
    expect(turnDial(spec, 0.3, 1)).toBe(0.4);
  });

  it('数値でない値を拒否する', () => {
    expect(() => dialPosition(dialSpecs.grind, NaN)).toThrow(RangeError);
    expect(() => turnDial(dialSpecs.grind, NaN, 1)).toThrow(RangeError);
  });
});

describe('1 目盛りの増減', () => {
  it.each([
    ['beanWeight', 15, 15.5, 14.5], ['waterWeight', 250, 255, 245], ['pourTime', 30, 35, 25],
    // 刻みに乗らない値は、その向きの隣の目盛りへ。
    ['beanWeight', 15.3, 15.5, 15], ['pourTime', 7, 10, 5], ['beanWeight', 12.3, 12.5, 12], ['waterWeight', 192, 195, 190], ['waterWeight', 190, 195, 185], ['waterWeight', 195, 200, 190],
    // 端では、外へは変わらない。
    ['waterWeight', 1000, 1000, 995], ['waterWeight', 5, 10, 5], ['waterWeight', 3, 5, 3], ['duration', 0, 1, 0],
    // 範囲の外の値は、外へは変わらず、内へは端になる。
    ['waterWeight', 1200, 1200, 1000], ['beanWeight', 0.2, 0.5, 0.2],
  ] as const)('%s の %s は、増やすと %s、減らすと %s', (kind, value, up, down) => {
    expect(turnDial(dialSpecs[kind], value, 1)).toBe(up);
    expect(turnDial(dialSpecs[kind], value, -1)).toBe(down);
  });
});

describe('目盛りの長さ', () => {
  it.each(kinds)('%s では、値が major の倍数なら太く、その半分の倍数なら中間、ほかは短い', (kind) => {
    const spec = dialSpecs[kind];
    for (let order = -2 * dialCycle(spec); order <= 2 * dialCycle(spec); order += 1) {
      const value = order * spec.step;
      const expected = Number.isInteger(value / spec.major) ? 'major' : Number.isInteger(value / (spec.major / 2)) ? 'half' : 'minor';
      expect(dialTick(spec, order)).toBe(expected);
    }
  });

  it.each([
    ['waterWeight', 254, 250], ['waterWeight', 272, 250], ['waterWeight', 275, 300], ['waterWeight', 1, 0], ['waterWeight', 1200, 1000],
    ['beanWeight', 15.3, 15], ['pourTime', 70, 60], ['duration', 185, 190],
  ] as const)('%s の %s に最も近い太い目盛りは %s', (kind, value, major) => {
    expect(nearestMajor(dialSpecs[kind], value)).toBe(major);
  });
});

describe('数字と読み上げ', () => {
  it.each([
    ['beanWeight', 15.5, '15.5', '15.5 グラム'], ['waterWeight', 250, '250', '250 グラム'], ['grind', 18, '18', '18 クリック'], ['waterTemp', 92, '92', '92 度'],
    ['duration', 185, '3:05', '3 分 5 秒'], ['pourTime', 90, '1:30', '1 分 30 秒'], ['pourTime', 45, '0:45', '45 秒'], ['pourTime', 0, '0:00', '0 秒'],
  ] as const)('%s の %s は、数字が「%s」、読み上げが「%s」', (kind, value, text, spoken) => {
    expect(dialText(dialSpecs[kind], value)).toBe(text);
    expect(spokenDial(dialSpecs[kind], value)).toBe(spoken);
  });
});

describe('直接打つ数字', () => {
  it('豆量と湯量だけ打てる', () => {
    expect(kinds.filter((kind) => dialSpecs[kind].direct !== null)).toEqual(['beanWeight', 'waterWeight']);
    expect(() => sanitizeDirect(dialSpecs.grind, '1')).toThrow(RangeError);
  });

  it('精度より細かい桁と数字以外は打てない', () => {
    expect(sanitizeDirect(dialSpecs.beanWeight, '12.34')).toBe('12.3');
    expect(sanitizeDirect(dialSpecs.beanWeight, '1.2.3')).toBe('1.2');
    expect(sanitizeDirect(dialSpecs.beanWeight, 'a1b2')).toBe('12');
    expect(sanitizeDirect(dialSpecs.waterWeight, '19.2')).toBe('19');
  });

  it('湯量は 5 g の目盛りに乗らない 1〜1000 g を直接打てる', () => {
    expect(dialSpecs.waterWeight.direct).toEqual({ min: 1, step: 1 });
    expect(parseDirect(dialSpecs.waterWeight, '3')).toBe(3);
    expect(parseDirect(dialSpecs.waterWeight, '192')).toBe(192);
  });

  it('湯量のダイヤルは 190 → 195 → 200 と動き、端数は丸めずに次の目盛りへ移る', () => {
    const spec = dialSpecs.waterWeight;
    expect(turnDial(spec, 190, 1)).toBe(195);
    expect(turnDial(spec, 195, 1)).toBe(200);
    expect(turnDial(spec, 192, 1)).toBe(195);
    expect(turnDial(spec, 192, -1)).toBe(190);
    expect(turnDial(spec, 3, 1)).toBe(5);
    expect(turnDial(spec, 3, -1)).toBe(3);
    expect(turnDial(spec, 1003, -1)).toBe(1000);
  });

  it.each([
    ['beanWeight', '12.3', 12.3], ['beanWeight', '0.1', 0.1], ['beanWeight', '100', 100], ['beanWeight', '.5', 0.5],
    ['beanWeight', '0', null], ['beanWeight', '0.0', null], ['beanWeight', '100.1', null], ['beanWeight', '', null], ['beanWeight', '.', null],
    ['waterWeight', '192', 192], ['waterWeight', '1', 1], ['waterWeight', '1000', 1000],
    ['waterWeight', '0', null], ['waterWeight', '1001', null], ['waterWeight', '', null],
  ] as const)('%s の「%s」は %s', (kind, text, expected) => {
    expect(parseDirect(dialSpecs[kind], text)).toBe(expected);
  });
});
