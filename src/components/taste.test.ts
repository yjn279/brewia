import { themes } from '../theme/tokens';
import { describeHistory, describeTaste, historySize, sameTaste, tasteAxis, tasteCell, tasteFromCell, tasteSize, validateTaste, TASTE_INDICES, type TasteBeads, type TasteValue } from './taste';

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

const { tasteMap, tasteMark, size, space } = themes.light;

describe('粒の直径', () => {
  it('未記録は 9 つとも同じ', () => {
    for (const [row, column] of cells) expect(tasteSize(tasteMap.beads, null, tasteFromCell(row, column))).toBe(104);
  });

  it.each([
    [[0, 0], [0, 0], 150], [[0, 0], [0, 1], 84], [[0, 0], [1, 1], 66], [[0, 0], [0, 2], 52], [[0, 0], [1, 2], 44], [[0, 0], [2, 2], 36],
    [[1, 1], [1, 1], 150], [[1, 1], [2, 1], 84], [[1, 1], [2, 0], 66], [[2, 1], [0, 0], 44], [[2, 1], [0, 1], 52],
  ])('%j を選ぶと、%j の粒は %s', ([row, column], [otherRow, otherColumn], expected) => {
    expect(tasteSize(tasteMap.beads, tasteFromCell(row, column), tasteFromCell(otherRow, otherColumn))).toBe(expected);
  });

  it('行の差と列の差を入れ替えても同じ', () => {
    for (const { beads } of [tasteMap, tasteMark]) for (const [row, column] of cells) expect(beads.sizes[row][column]).toBe(beads.sizes[column][row]);
  });
});

describe('粒の中心と押せる範囲の境目', () => {
  it.each([
    [null, [52, 164, 276], [0, 108, 220, 328]],
    [0, [75, 201, 282], [0, 154.5, 249.5, 328]],
    [1, [42, 164, 286], [0, 86.5, 241.5, 328]],
    [2, [46, 127, 253], [0, 78.5, 173.5, 328]],
  ])('選んだ番号 %s', (chosen, centers, edges) => {
    expect(tasteAxis(tasteMap.beads, chosen)).toEqual({ centers, edges });
  });

  it('ふくらんだ粒は、自分の押せる範囲からはみ出さない', () => {
    for (const chosen of TASTE_INDICES) {
      const { centers, edges } = tasteAxis(tasteMap.beads, chosen);
      const radius = tasteMap.beads.sizes[0][0] / 2;
      expect(centers[chosen] - radius).toBeGreaterThanOrEqual(edges[chosen]);
      expect(centers[chosen] + radius).toBeLessThanOrEqual(edges[chosen + 1]);
    }
  });

  it('いちばん狭い画面（幅 320）と最大の文字でも、押せる範囲は一辺 44 以上ある', () => {
    const { beads, axis } = tasteMap;
    const ratio = (320 - 2 * space.edge - axis.width * axis.scale - axis.gap) / beads.side;
    for (const chosen of [null, ...TASTE_INDICES]) {
      const { edges } = tasteAxis(beads, chosen);
      for (const index of TASTE_INDICES) expect((edges[index + 1] - edges[index]) * ratio).toBeGreaterThanOrEqual(size.touch);
    }
  });
});

// 粒どうしのすき間のいちばん小さい値と、正方形からのはみ出しのいちばん大きい値。tagged は名前の札を置く粒。
function fit(beads: TasteBeads, value: TasteValue | null, tagged: readonly TasteValue[] = []) {
  const chosen = value === null ? { row: null, column: null } : tasteCell(value);
  const x = tasteAxis(beads, chosen.column).centers;
  const y = tasteAxis(beads, chosen.row).centers;
  const discs = cells.map(([row, column]) => {
    const taste = tasteFromCell(row, column);
    const smallest = tagged.some((other) => sameTaste(other, taste)) ? tasteMap.tag.bead : 0;
    return { x: x[column], y: y[row], radius: Math.max(tasteSize(beads, value, taste), smallest) / 2 };
  });
  const gaps = discs.flatMap((disc, index) => discs.slice(index + 1).map((other) => Math.hypot(disc.x - other.x, disc.y - other.y) - disc.radius - other.radius));
  const outs = discs.flatMap((disc) => [disc.radius - disc.x, disc.radius - disc.y, disc.x + disc.radius - beads.side, disc.y + disc.radius - beads.side]);
  return { gap: Math.min(...gaps), out: Math.max(...outs) };
}

describe('粒の重なり', () => {
  const values = [null, ...cells.map(([row, column]) => tasteFromCell(row, column))];

  it.each(values)('%j のとき、どの粒に札を置いても、粒は 5 以上離れ、正方形に収まる', (value) => {
    const every = cells.map(([row, column]) => tasteFromCell(row, column));
    for (const first of every) for (const second of every) for (const third of every) {
      const { gap, out } = fit(tasteMap.beads, value, [first, second, third]);
      expect(gap).toBeGreaterThanOrEqual(5);
      expect(out).toBeLessThanOrEqual(0);
    }
  });

  it.each(values)('小さな印でも、%j のとき、粒は重ならず、正方形に収まる', (value) => {
    const { gap, out } = fit(tasteMark.beads, value);
    expect(gap).toBeGreaterThan(0);
    expect(out).toBeLessThanOrEqual(0);
  });
});

describe('これまでの味わい', () => {
  const { tasteHistory, tasteHistoryMark } = themes.light;
  const at = (strength: number, bias: number, count: number) => ({ taste: { strength, bias }, count });
  const counts = [at(0, 0, 3), at(1, -1, 5), at(-1, 0, 1)];

  it('粒の面積は、選んだ回数に比例して点より大きくなり、いちばん多い味わいで most になる', () => {
    expect(historySize(tasteHistory, counts, { strength: 1, bias: -1 })).toBe(82);
    expect(historySize(tasteHistory, counts, { strength: 0, bias: 0 })).toBeCloseTo(10 + 72 * Math.sqrt(3 / 5));
    expect(historySize(tasteHistory, counts, { strength: 1, bias: 1 })).toBe(10);
    expect(historySize(tasteHistory, [], { strength: 0, bias: 0 })).toBe(10);
  });
  it.each([tasteHistory, tasteHistoryMark])('いちばん大きい粒が並んでも、重ならず、正方形に収まる', ({ side, centers, most }) => {
    expect(centers[1] - centers[0]).toBeGreaterThan(most);
    expect(centers[2] - centers[1]).toBeGreaterThan(most);
    expect(centers[0] - most / 2).toBeGreaterThanOrEqual(-0.5);
    expect(centers[2] + most / 2).toBeLessThanOrEqual(side + 0.5);
  });
  it('多い順に、回数を添えて読み上げる', () => {
    expect(describeHistory(counts)).toBe('濃い、酸味が 5 回、どちらもちょうどいいが 3 回、薄いが 1 回');
    expect(describeHistory([])).toBe('未記録');
  });
});
