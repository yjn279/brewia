import { durationSeconds, elapsedMs, elapsedSeconds, formatClock } from './timer';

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
