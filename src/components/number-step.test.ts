import { stepNumber, validateNumberStep } from './number-step';

const options = { min: 0, max: 100, step: 0.1, initialValue: 15 };

describe('数値の増減', () => {
  it('未設定は指定された初期値から始まり、0 は数値として増減する', () => {
    expect(stepNumber(null, 1, options)).toBe(15);
    expect(stepNumber(null, -1, options)).toBe(15);
    expect(stepNumber(0, 1, options)).toBe(0.1);
  });

  it('小数の増減を繰り返しても端数が残らない', () => {
    let value = 0;
    for (let index = 0; index < 10; index++) value = stepNumber(value, 1, options);
    expect(value).toBe(1);
    for (let index = 0; index < 10; index++) value = stepNumber(value, -1, options);
    expect(value).toBe(0);
    expect(stepNumber(15.05, 1, options)).toBe(15.15);
  });

  it('上下限で止まり、端数のある上限も超えない', () => {
    expect(stepNumber(0, -1, options)).toBe(0);
    expect(stepNumber(100, 1, options)).toBe(100);
    expect(stepNumber(99.95, 1, options)).toBe(100);
  });

  it('整数と指数表記の刻み幅に対応する', () => {
    expect(stepNumber(250, 1, { min: 0, max: 1000, step: 10, initialValue: 250 })).toBe(260);
    expect(stepNumber(1e-7, 1, { min: 0, max: 1, step: 1e-7, initialValue: 0 })).toBe(2e-7);
  });

  it.each([
    { ...options, step: 0 }, { ...options, step: -1 }, { ...options, min: 101 },
    { ...options, initialValue: -1 }, { ...options, max: Infinity }, { ...options, min: NaN },
  ])('不正な設定を拒否する: %j', (invalid) => {
    expect(() => validateNumberStep(null, invalid)).toThrow(RangeError);
  });

  it.each([-1, 101, NaN, Infinity])('範囲外の値 %s を代わりの値に置き換えない', (value) => {
    expect(() => stepNumber(value, 1, options)).toThrow(RangeError);
  });

  it('安全な整数計算ができない精度を拒否する', () => {
    expect(() => stepNumber(1, 1, { min: 0, max: 100, step: 1e-16, initialValue: 1 })).toThrow(RangeError);
  });
});
