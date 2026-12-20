import { describeTaste, tasteFromCell, validateTaste } from './taste';

describe('味わいの格子座標', () => {
  it.each([
    [0, 0, { strength: 1, bias: -1 }], [0, 1, { strength: 1, bias: 0 }], [0, 2, { strength: 1, bias: 1 }],
    [1, 0, { strength: 0, bias: -1 }], [1, 1, { strength: 0, bias: 0 }], [1, 2, { strength: 0, bias: 1 }],
    [2, 0, { strength: -1, bias: -1 }], [2, 1, { strength: -1, bias: 0 }], [2, 2, { strength: -1, bias: 1 }],
  ])('9 マス: 行 %s、列 %s は %j（上が濃い・左が酸味・真ん中が両軸 0）', (row, column, expected) => {
    expect(tasteFromCell(row, column)).toEqual(expected);
  });

  it.each([[-1, 0], [3, 0], [0, 3], [0, -1], [0.5, 0], [NaN, 0], [0, Infinity]])('無効な格子座標 (%s, %s) を拒否する', (row, column) => {
    expect(() => tasteFromCell(row, column)).toThrow(RangeError);
  });
});

describe('味わいの値', () => {
  it.each([-1, 0, 1])('%s を受け付ける', (axis) => {
    expect(() => validateTaste({ strength: axis, bias: axis })).not.toThrow();
  });

  it.each([{ strength: 2, bias: 0 }, { strength: -2, bias: 0 }, { strength: 0, bias: 2 }, { strength: 0, bias: -2 }, { strength: 0.5, bias: 0 }, { strength: NaN, bias: 0 }, { strength: 0, bias: Infinity }])('−1・0・+1 以外を拒否する: %j', (value) => {
    expect(() => validateTaste(value)).toThrow(RangeError);
    expect(() => describeTaste(value)).toThrow(RangeError);
  });
});

describe('味わいの言い表し方', () => {
  it('未記録と両軸 0 を区別する', () => {
    expect(describeTaste(null)).toBe('味わい未記録');
    expect(describeTaste({ strength: 0, bias: 0 })).toBe('ちょうどいい');
  });

  it.each([
    [1, -1, '濃い・酸味'], [1, 0, '濃い'], [1, 1, '濃い・苦味'],
    [0, -1, '酸味'], [0, 0, 'ちょうどいい'], [0, 1, '苦味'],
    [-1, -1, '薄い・酸味'], [-1, 0, '薄い'], [-1, 1, '薄い・苦味'],
  ])('濃さ %s、偏り %s は「%s」', (strength, bias, expected) => {
    expect(describeTaste({ strength, bias })).toBe(expected);
  });
});
