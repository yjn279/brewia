import { describeTaste, tasteFromCell, tasteFromPoint, validateTaste } from './taste';

describe('味わいの格子座標', () => {
  it('25 マスで −2〜+2 の組み合わせを重複なく選べる', () => {
    const results = new Set<string>();
    for (let row = 0; row < 5; row++) {
      for (let column = 0; column < 5; column++) {
        const value = tasteFromCell(row, column);
        expect(value).toEqual({ strength: 2 - row, bias: column - 2 });
        results.add(JSON.stringify(value));
      }
    }
    expect(results.size).toBe(25);
  });

  it.each([
    [0, 0, { strength: 2, bias: -2 }],
    [4, 0, { strength: -2, bias: -2 }],
    [0, 4, { strength: 2, bias: 2 }],
    [4, 4, { strength: -2, bias: 2 }],
    [2, 2, { strength: 0, bias: 0 }],
  ])('行 %s、列 %s の向きが正しい', (row, column, expected) => {
    expect(tasteFromCell(row, column)).toEqual(expected);
  });

  it.each([[-1, 0], [5, 0], [0, 5], [0, -1], [0.5, 0], [NaN, 0], [0, Infinity]])('無効な格子座標 (%s, %s) を拒否する', (row, column) => {
    expect(() => tasteFromCell(row, column)).toThrow(RangeError);
  });
});

describe('パッド内の位置', () => {
  it('縦横の大きさが異なっても全マスの中央が対応する', () => {
    for (let row = 0; row < 5; row++) {
      for (let column = 0; column < 5; column++) {
        expect(tasteFromPoint(column * 40 + 20, row * 60 + 30, 200, 300)).toEqual(tasteFromCell(row, column));
      }
    }
  });

  it('外周を含み、マスの境界は右・下のマスになる', () => {
    expect(tasteFromPoint(0, 0, 250, 250)).toEqual({ strength: 2, bias: -2 });
    expect(tasteFromPoint(250, 250, 250, 250)).toEqual({ strength: -2, bias: 2 });
    expect(tasteFromPoint(49.99, 49.99, 250, 250)).toEqual({ strength: 2, bias: -2 });
    expect(tasteFromPoint(50, 50, 250, 250)).toEqual({ strength: 1, bias: -1 });
  });

  it.each([
    [-1, 0, 250, 250], [0, -1, 250, 250], [251, 0, 250, 250], [0, 251, 250, 250],
    [0, 0, 0, 250], [0, 0, 250, -1], [NaN, 0, 250, 250], [0, 0, Infinity, 250],
  ])('不正な位置・寸法 (%s, %s, %s, %s) を拒否する', (x, y, width, height) => {
    expect(() => tasteFromPoint(x, y, width, height)).toThrow(RangeError);
  });
});

describe('味わいの表示', () => {
  it('未記録と両軸 0 を区別する', () => {
    expect(describeTaste(null)).toBe('味わい未記録');
    expect(describeTaste({ strength: 0, bias: 0 })).toBe('どちらもちょうどいい');
  });

  it('軸の向きと説明が一致する', () => {
    expect(describeTaste({ strength: 2, bias: -2 })).toBe('濃い、酸味が強い');
    expect(describeTaste({ strength: -2, bias: 2 })).toBe('薄い、苦味が強い');
    expect(describeTaste({ strength: 1, bias: -1 })).toBe('やや濃い、やや酸味寄り');
  });

  it.each([{ strength: 3, bias: 0 }, { strength: 0, bias: -3 }, { strength: 0.5, bias: 0 }, { strength: NaN, bias: 0 }, { strength: 0, bias: Infinity }])('不正な味わいを拒否する: %j', (value) => {
    expect(() => validateTaste(value)).toThrow(RangeError);
    expect(() => describeTaste(value)).toThrow(RangeError);
  });
});
