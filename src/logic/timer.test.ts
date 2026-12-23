import { clockText, durationSeconds, elapsedMs, elapsedSeconds, formatClock, parseClock, typeClock } from './timer';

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

describe('「分:秒」の欄', () => {
  const type = (keys: string[], from = '') => keys.reduce((text, key) => typeClock(text, `${text}${key}`), from);
  const erase = (from: string, times: number) => Array.from({ length: times }).reduce<string>((text) => typeClock(text, text.slice(0, -1)), from);
  it('数字を打つたびに、末尾の 2 桁を秒とする「分:秒」で出す', () => {
    expect(type(['1'])).toBe('0:01');
    expect(type(['1', '2'])).toBe('0:12');
    expect(type(['1', '2', '5'])).toBe('1:25');
    expect(type(['1', '2', '5', '9'])).toBe('12:59');
  });
  it('0 を打てば 0:00 で、続けて打った数字は秒に入る', () => {
    expect(type(['0'])).toBe('0:00');
    expect(type(['5'], '0:00')).toBe('0:05');
    expect(type(['3', '0'], '0:00')).toBe('0:30');
  });
  it('分は 2 桁まで。それより多く打っても変わらない', () => {
    expect(type(['5'], '99:59')).toBe('99:59');
  });
  it('消すと末尾から 1 桁ずつ消え、数字がなくなれば空欄', () => {
    expect(erase('1:25', 1)).toBe('0:12');
    expect(erase('1:25', 2)).toBe('0:01');
    expect(erase('1:25', 3)).toBe('');
    expect(erase('0:00', 1)).toBe('');
    expect(erase('0:01', 1)).toBe('');
    expect(erase('120:00', 1)).toBe('12:00');
  });
  it('空欄は null、「分:秒」は秒にし、秒が 60 以上か形が違えば NaN', () => {
    expect(parseClock('')).toBeNull();
    expect(parseClock(' ')).toBeNull();
    expect(parseClock('0:00')).toBe(0);
    expect(parseClock('1:25')).toBe(85);
    expect(parseClock('99:59')).toBe(5999);
    expect(parseClock('1:75')).toBeNaN();
    expect(parseClock('1:60')).toBeNaN();
    expect(parseClock('125')).toBeNaN();
    expect(parseClock('1:5')).toBeNaN();
  });
  it('保存した秒は、桁数によらず欄の文字と行き来できる。未記録は空欄', () => {
    for (const seconds of [0, 5, 85, 5999, 7200]) expect(parseClock(clockText(seconds))).toBe(seconds);
    expect(clockText(null)).toBe('');
  });
});
