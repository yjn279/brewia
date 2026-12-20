import { durationSeconds, elapsedMs, elapsedSeconds, formatClock, nextLap } from './timer';

describe('elapsedSeconds', () => {
  it('現在時刻 − 開始時刻から求め、秒未満は切り捨てる', () => {
    expect(elapsedSeconds(1000, 1000)).toBe(0);
    expect(elapsedSeconds(1000, 1999)).toBe(0);
    expect(elapsedSeconds(1000, 66_999)).toBe(65);
  });
  it('時計が戻った（現在 < 開始）なら例外', () => {
    expect(() => elapsedSeconds(2000, 1999)).toThrow(RangeError);
    expect(() => elapsedMs(2000, 1999)).toThrow(RangeError);
  });
  it('数値でない時刻は例外', () => {
    expect(() => elapsedSeconds(NaN, 1)).toThrow(RangeError);
    expect(() => elapsedSeconds(1, Infinity)).toThrow(RangeError);
  });
});

describe('durationSeconds', () => {
  it('終了と開始の差を四捨五入する', () => {
    expect(durationSeconds(0, 149_499)).toBe(149);
    expect(durationSeconds(0, 149_500)).toBe(150);
    expect(durationSeconds(5, 5)).toBe(0);
  });
  it('終了が開始より前なら例外', () => {
    expect(() => durationSeconds(10, 9)).toThrow(RangeError);
  });
});

describe('nextLap', () => {
  const pours = [
    { time: 0, water: 50 },
    { time: 45, water: 150 },
  ];
  it('ラップ 0 件なら 1 投目になる', () => {
    expect(nextLap(0, 12_000, [], [])).toEqual({ number: 1, seconds: 12, water: null });
  });
  it('注湯の手順があれば同じ番目の累計湯量を引き継ぐ', () => {
    const l1 = nextLap(0, 10_000, [], pours);
    const l2 = nextLap(0, 50_000, [l1], pours);
    expect(l1).toEqual({ number: 1, seconds: 10, water: 50 });
    expect(l2).toEqual({ number: 2, seconds: 50, water: 150 });
  });
  it('手順より多い投目の湯量は null', () => {
    const laps = [1, 2].map((n) => ({ number: n, seconds: n, water: null }));
    expect(nextLap(0, 90_000, laps, pours)).toEqual({ number: 3, seconds: 90, water: null });
  });
  it('時計が戻っていれば例外', () => {
    expect(() => nextLap(5000, 4000, [], [])).toThrow(RangeError);
  });
});

describe('formatClock', () => {
  it('分:秒にする', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(65)).toBe('1:05');
    expect(formatClock(600)).toBe('10:00');
  });
  it('負数・非整数は例外', () => {
    expect(() => formatClock(-1)).toThrow(RangeError);
    expect(() => formatClock(1.5)).toThrow(RangeError);
  });
});
