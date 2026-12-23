import { themes } from '../theme/tokens';
import { describeTaste, sameTaste, tasteCell, tasteCorners, tasteFromCell, tasteTracks, validateTaste, TASTE_INDICES, type TasteTracks, type TasteValue } from './taste';

const cells = TASTE_INDICES.flatMap((row) => TASTE_INDICES.map((column) => [row, column] as const));

describe('味わいの格子座標', () => {
  it.each([
    [0, 0, { strength: 1, bias: -1 }], [0, 1, { strength: 1, bias: 0 }], [0, 2, { strength: 1, bias: 1 }],
    [1, 0, { strength: 0, bias: -1 }], [1, 1, { strength: 0, bias: 0 }], [1, 2, { strength: 0, bias: 1 }],
    [2, 0, { strength: -1, bias: -1 }], [2, 1, { strength: -1, bias: 0 }], [2, 2, { strength: -1, bias: 1 }],
  ])('行 %s、列 %s は %j（上が濃い・左が酸味・真ん中が両軸 0）', (row, column, value) => {
    expect(tasteFromCell(row, column)).toEqual(value);
    expect(tasteCell(value)).toEqual({ row, column });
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
    expect(() => tasteCell(value)).toThrow(RangeError);
  });

  it('同じ味わいの比べ方は未記録と 0 を区別する', () => {
    expect(sameTaste(null, null)).toBe(true);
    expect(sameTaste(null, { strength: 0, bias: 0 })).toBe(false);
    expect(sameTaste({ strength: 0, bias: 0 }, { strength: 0, bias: 0 })).toBe(true);
    expect(sameTaste({ strength: 1, bias: 0 }, { strength: 0, bias: 1 })).toBe(false);
  });
});

describe('味わいの言い表し方', () => {
  it.each<[TasteValue | null, string]>([
    [null, '未記録'],
    [{ strength: 0, bias: 0 }, 'どちらもちょうどいい'],
    [{ strength: 1, bias: 0 }, '濃い'],
    [{ strength: -1, bias: 0 }, '薄い'],
    [{ strength: 0, bias: -1 }, '酸味'],
    [{ strength: 0, bias: 1 }, '苦味'],
    [{ strength: 1, bias: -1 }, '濃い、酸味'],
    [{ strength: 1, bias: 1 }, '濃い、苦味'],
    [{ strength: -1, bias: -1 }, '薄い、酸味'],
    [{ strength: -1, bias: 1 }, '薄い、苦味'],
  ])('%j は「%s」', (value, expected) => {
    expect(describeTaste(value)).toBe(expected);
  });
});

describe('行と列の太さ', () => {
  const { gap, chosen, touch, axis } = themes.light.tasteMap;
  // 一辺 side の図の中で、比 tracks が占める 3 つの太さ（pt）。
  const sizes = (tracks: TasteTracks, side: number) => {
    const total = tracks[0] + tracks[1] + tracks[2];
    return tracks.map((track) => (track / total) * (side - 2 * gap));
  };

  it('未記録は等分、値があればその行と列が 2 倍になる（iPhone 17 の一辺 328）', () => {
    const none = tasteTracks({ value: null, chosen });
    expect(sizes(none.rows, 328)).toEqual([108, 108, 108]);
    expect(sizes(none.columns, 328)).toEqual([108, 108, 108]);
    const { rows, columns } = tasteTracks({ value: { strength: 1, bias: 1 }, chosen });
    expect(sizes(rows, 328)).toEqual([162, 81, 81]);
    expect(sizes(columns, 328)).toEqual([81, 81, 162]);
  });

  it.each(cells)('(%s, %s) を選ぶと、その面の幅と高さが同じになる', (row, column) => {
    const { rows, columns } = tasteTracks({ value: tasteFromCell(row, column), chosen });
    expect(rows[row]).toBe(chosen);
    expect(columns[column]).toBe(chosen);
    expect(sizes(rows, 328)[row]).toBeCloseTo(sizes(columns, 328)[column], 9);
  });

  it('触れている行と列は少し広がり、選んだ行と列は選んだときの太さのまま', () => {
    const touched = tasteFromCell(0, 2);
    expect(tasteTracks({ value: null, chosen, touched, touch })).toEqual({ rows: [touch, 1, 1], columns: [1, 1, touch] });
    expect(tasteTracks({ value: tasteFromCell(0, 0), chosen, touched, touch })).toEqual({ rows: [chosen, 1, 1], columns: [chosen, 1, touch] });
  });

  it('いちばん狭い画面（幅 320）と最大の文字でも、どの面も押せる大きさ 44 がある', () => {
    const narrowest = 320 - 2 * themes.light.space.xl - axis.width * axis.scale - axis.gap;
    for (const [row, column] of cells) {
      for (const [touchedRow, touchedColumn] of cells) {
        const { rows, columns } = tasteTracks({ value: tasteFromCell(row, column), chosen, touched: tasteFromCell(touchedRow, touchedColumn), touch });
        expect(Math.min(...sizes(rows, narrowest), ...sizes(columns, narrowest))).toBeGreaterThanOrEqual(themes.light.size.touch);
      }
    }
  });

  it('小さな印は、値の面が 14、ほかが 6 になる', () => {
    const mark = themes.light.tasteMark;
    const { rows } = tasteTracks({ value: tasteFromCell(1, 1), chosen: mark.chosen });
    const total = rows[0] + rows[1] + rows[2];
    expect(rows.map((row) => (row / total) * (mark.size - 2 * mark.gap))).toEqual([6, 14, 6].map((size) => expect.closeTo(size, 9)));
  });
});

describe('面の角丸', () => {
  it('四隅の面は外側の角だけが大きい', () => {
    expect(tasteCorners(0, 0, 28, 4)).toEqual({ borderTopLeftRadius: 28, borderTopRightRadius: 4, borderBottomLeftRadius: 4, borderBottomRightRadius: 4 });
    expect(tasteCorners(0, 2, 28, 4)).toEqual({ borderTopLeftRadius: 4, borderTopRightRadius: 28, borderBottomLeftRadius: 4, borderBottomRightRadius: 4 });
    expect(tasteCorners(2, 0, 28, 4)).toEqual({ borderTopLeftRadius: 4, borderTopRightRadius: 4, borderBottomLeftRadius: 28, borderBottomRightRadius: 4 });
    expect(tasteCorners(2, 2, 28, 4)).toEqual({ borderTopLeftRadius: 4, borderTopRightRadius: 4, borderBottomLeftRadius: 4, borderBottomRightRadius: 28 });
  });

  it.each(cells.filter(([row, column]) => row === 1 || column === 1))('(%s, %s) は 4 つの角がそろう', (row, column) => {
    expect(new Set(Object.values(tasteCorners(row, column, 28, 4)))).toEqual(new Set([4]));
  });
});
