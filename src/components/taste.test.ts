import { themes } from '../theme/tokens';
import { describeHistory, describeTaste, historySize, sameTaste, tasteCell, tasteFromCell, tastePlane, validateTaste, TASTE_INDICES, type TasteValue } from './taste';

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

const { tasteHistory, tasteMap, tasteMark, size, space, typography } = themes.light;

// side は平面の一辺、scale は軸の言葉の拡大の倍率。
const planeAt = (side: number, scale: number) => {
  const word = { ...tasteMap.word, width: tasteMap.word.width * scale, height: typography.overline.lineHeight * scale };
  return { word, ...tastePlane({ ...tasteMap, word }, side) };
};

describe('味わいの平面の寸法', () => {
  it('幅 402 の画面では、直径 93 ほどの丸を、96 ほどの間で並べる', () => {
    const { half, disc, centers, edges, words } = planeAt(402 - 2 * space.edge, 1);
    expect(half).toBe(151);
    expect(disc).toBeCloseTo(93.3, 1);
    expect(centers.map(Math.round)).toEqual([85, 181, 277]);
    expect(edges.map(Math.round)).toEqual([0, 133, 229, 362]);
    expect(words).toEqual({ x: 168, y: 164 });
  });

  // いちばん狭い画面は幅 320。
  describe.each([[320, 1], [320, tasteMap.word.scale], [375, 1], [375, tasteMap.word.scale], [440, 1]])('幅 %s の画面で、軸の言葉が %s 倍のとき', (screen, scale) => {
    const side = screen - 2 * space.edge;
    const { word, half, disc, centers, edges, words } = planeAt(side, scale);

    it('両端の丸が矢印の先に掛からず、隣り合う丸も重ならない', () => {
      expect(side / 2 - half).toBeLessThanOrEqual(centers[0] - disc / 2 - tasteMap.arrow.head);
      expect(side / 2 + half).toBeGreaterThanOrEqual(centers[2] + disc / 2 + tasteMap.arrow.head);
      for (const index of [0, 1]) expect(centers[index + 1] - centers[index] - disc).toBeCloseTo(tasteMap.apart);
    });

    it('軸の言葉が、矢印の先の外側に、正方形からはみ出さずに入る', () => {
      expect(words.x - word.width / 2).toBeGreaterThan(half);
      expect(words.y - word.height / 2).toBeGreaterThan(half);
      expect(words.x + word.width / 2).toBeLessThanOrEqual(side / 2 + 0.001);
      expect(words.y + word.height / 2).toBeLessThanOrEqual(side / 2 + 0.001);
    });

    it('押せる範囲は一辺 44 以上あり、選べる場所を示す丸は選んだ丸より小さい', () => {
      for (const index of TASTE_INDICES) expect(edges[index + 1] - edges[index]).toBeGreaterThanOrEqual(size.touch);
      expect(tasteMap.place + tasteMap.touch).toBeLessThan(disc);
    });
  });
});

describe('味わいの小さな印', () => {
  it.each([['選んだ丸', tasteMark.disc], ['これまでの味わいの丸', tasteMark.history.most]])('%s が、枠に収まり、真ん中の丸から離れて見分けられる', (_, disc) => {
    const { side, half, centers } = tasteMark;
    expect(centers[1]).toBe(side / 2);
    expect(centers[0] - disc / 2).toBeGreaterThanOrEqual(0);
    expect(centers[2] + disc / 2).toBeLessThanOrEqual(side);
    expect(centers[1] - centers[0]).toBeGreaterThanOrEqual(disc * 0.9);
    expect(half).toBeLessThanOrEqual(side / 2 + 0.001);
  });

  it('これまでの味わいの丸は、隣どうしで重ならない', () => {
    expect(tasteMark.centers[1] - tasteMark.centers[0]).toBeGreaterThan(tasteMark.history.most);
  });
});

describe('これまでの味わい', () => {
  const at = (strength: number, bias: number, count: number) => ({ taste: { strength, bias }, count });
  const counts = [at(0, 0, 3), at(1, -1, 5), at(-1, 0, 1)];

  it('丸の面積は、選んだ回数に比例して点より大きくなり、いちばん多い味わいで most になる', () => {
    expect(historySize(tasteHistory, counts, { strength: 1, bias: -1 })).toBe(56);
    expect(historySize(tasteHistory, counts, { strength: 0, bias: 0 })).toBeCloseTo(10 + 46 * Math.sqrt(3 / 5));
    expect(historySize(tasteHistory, counts, { strength: 1, bias: 1 })).toBe(10);
    expect(historySize(tasteHistory, [], { strength: 0, bias: 0 })).toBe(10);
  });
  it('いちばん大きい丸が並んでも、重ならず、味わいの図の丸より大きくならない', () => {
    expect(tasteHistory.most).toBeLessThanOrEqual(planeAt(tasteHistory.side, 1).disc);
  });
  it('多い順に、回数を添えて読み上げる', () => {
    expect(describeHistory(counts)).toBe('濃い、酸味が 5 回、どちらもちょうどいいが 3 回、薄いが 1 回');
    expect(describeHistory([])).toBe('未記録');
  });
});
