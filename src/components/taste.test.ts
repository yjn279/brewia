import { themes } from '../theme/tokens';
import { describeHistory, describeTaste, historyLevel, HISTORY_LEVELS, nameRows, namesInDisc, nameWidth, nearestTaste, sameTaste, tasteCell, tasteFromCell, tastePlane, validateTaste, TASTE_INDICES, type TasteValue } from './taste';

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

const { tasteMap, tasteMark, size, space, typography } = themes.light;

// side は面の一辺、scale は軸の言葉の拡大の倍率。
const planeAt = (side: number, scale: number) => {
  const word = { width: tasteMap.word.width * scale, height: typography.overline.lineHeight * scale };
  return { word, ...tastePlane({ ...tasteMap, word }, side) };
};

describe('味わいの面の寸法', () => {
  it('幅 402 の画面では、直径 90 ほどの丸を、93 ほどの間で並べる', () => {
    const { half, disc, centers, edges, words } = planeAt(402 - 2 * space.edge, 1);
    expect(half).toBe(165);
    expect(disc).toBeCloseTo(90.4, 1);
    expect(centers.map(Math.round)).toEqual([88, 181, 274]);
    expect(edges.map(Math.round)).toEqual([0, 134, 228, 362]);
    expect(words).toEqual({ strong: { x: 206, y: 25 }, weak: { x: 206, y: 337 }, sour: { x: 29, y: 202 }, bitter: { x: 333, y: 202 } });
  });

  // いちばん狭い画面は幅 320。
  describe.each([[320, 1], [320, tasteMap.word.scale], [375, 1], [375, tasteMap.word.scale], [440, 1]])('幅 %s の画面で、軸の言葉が %s 倍のとき', (screen, scale) => {
    const side = screen - 2 * space.edge;
    const { word, half, disc, centers, edges, words } = planeAt(side, scale);
    const spots = TASTE_INDICES.flatMap((row) => TASTE_INDICES.map((column) => ({ x: centers[column], y: centers[row] })));

    it('どこに置いた丸も、軸の言葉に触れず、矢印の先に掛からない', () => {
      for (const at of Object.values(words)) for (const spot of spots) {
        const gap = Math.hypot(Math.max(0, Math.abs(spot.x - at.x) - word.width / 2), Math.max(0, Math.abs(spot.y - at.y) - word.height / 2)) - disc / 2;
        expect(gap).toBeGreaterThanOrEqual(tasteMap.clear - 0.001);
      }
      expect(centers[0] - disc / 2).toBeGreaterThanOrEqual(side / 2 - half + tasteMap.arrow.head);
    });

    it('隣り合う丸が重ならない', () => {
      for (const index of [0, 1]) expect(centers[index + 1] - centers[index] - disc).toBeCloseTo(tasteMap.apart);
    });

    it('押せる範囲は一辺 44 以上ある', () => {
      for (const index of TASTE_INDICES) expect(edges[index + 1] - edges[index]).toBeGreaterThanOrEqual(size.touch);
    });
  });

  it('離した所からいちばん近い場所に収まる', () => {
    const { centers } = planeAt(362, 1);
    expect(nearestTaste(centers, { x: 130, y: 140 })).toEqual({ strength: 0, bias: -1 });
    expect(nearestTaste(centers, { x: 45, y: 317 })).toEqual({ strength: -1, bias: -1 });
    expect(nearestTaste(centers, { x: 181, y: 181 })).toEqual({ strength: 0, bias: 0 });
  });
});

describe('丸の中の名前', () => {
  const { most, scale } = tasteMap.names;

  it('入る人数までは全員を並べる', () => {
    expect(namesInDisc(['自分'], '自分', most)).toEqual({ shown: ['自分'], rest: 0 });
    expect(namesInDisc(['自分', 'はるか', 'ゆい'], 'はるか', most)).toEqual({ shown: ['自分', 'はるか', 'ゆい'], rest: 0 });
  });
  it('入らないときは、選んでいる人を残して、残りの人数をまとめる', () => {
    expect(namesInDisc(['自分', 'はるか', 'ゆい', 'れん'], 'れん', most)).toEqual({ shown: ['自分', 'れん'], rest: 2 });
    expect(namesInDisc(['自分', 'はるか', 'ゆい', 'れん', 'みお'], '自分', most)).toEqual({ shown: ['自分', 'はるか'], rest: 3 });
    expect(namesInDisc(['自分', 'はるか', 'ゆい', 'れん'], 'みお', most)).toEqual({ shown: ['自分', 'はるか'], rest: 2 });
    expect(namesInDisc(['自分', 'はるか'], 'はるか', 1)).toEqual({ shown: ['はるか'], rest: 1 });
  });
  it.each([[402, 1, 3], [375, 1, 3], [402, tasteMap.word.scale, 2], [375, tasteMap.word.scale, 2]])('幅 %s の画面で、文字が %s 倍のとき、3 文字の名前を %s 行まで並べる', (screen, fontScale, rows) => {
    const text = Math.min(fontScale, scale);
    const least = 3 * typography.caption.fontSize * text;
    const { disc } = planeAt(screen - 2 * space.edge, fontScale);
    expect(nameRows(disc, typography.caption.lineHeight * text, { most, least: least + 2 * tasteMap.names.margin })).toBe(rows);
    expect(nameWidth(disc, typography.caption.lineHeight * text, rows) - 2 * tasteMap.names.margin).toBeGreaterThanOrEqual(least);
  });
});

describe('味わいの小さな印', () => {
  it('丸が、角の丸い地からはみ出さない', () => {
    const { side, radius, centers, disc } = tasteMark;
    expect(centers[1]).toBe(side / 2);
    expect(centers[0] - disc / 2).toBeGreaterThanOrEqual(0);
    expect(centers[2] + disc / 2).toBeLessThanOrEqual(side);
    expect(Math.hypot(radius - centers[0], radius - centers[0]) + disc / 2).toBeLessThanOrEqual(radius);
  });

  it('線が、端に置いた丸の外まで伸びて、印の地に収まる', () => {
    const { side, half, centers, disc } = tasteMark;
    expect(half - (centers[2] - centers[1]) - disc / 2).toBeGreaterThanOrEqual(2);
    expect(half).toBeLessThan(side / 2);
  });
});

describe('これまでの味わい', () => {
  const at = (strength: number, bias: number, count: number) => ({ taste: { strength, bias }, count });
  const counts = [at(0, 0, 3), at(1, -1, 5), at(-1, 0, 1)];

  // いちばん多い所が most 回のとき、count 回選んだ所の段。
  const levelOf = (count: number, most: number) => historyLevel([at(1, 1, most), ...(count > 0 ? [at(0, 0, count)] : [])], { strength: 0, bias: 0 });
  it.each([
    [0, 9, 0], [1, 9, 1], [2, 9, 1], [3, 9, 2], [5, 9, 2], [6, 9, 3], [8, 9, 3], [9, 9, 4],
    [1, 1, 4], [1, 2, 2], [1, 3, 2], [2, 3, 3], [1, 100, 1], [33, 100, 1], [34, 100, 2], [66, 100, 2], [67, 100, 3], [99, 100, 3],
  ])('%s 回（いちばん多い所は %s 回）の濃さは、段 %s', (count, most, level) => {
    expect(levelOf(count, most)).toBe(level);
  });
  it('1 回だけ選んだ人は、その 1 か所だけがいちばん濃く、一度も選んでいなければ、どこも 0', () => {
    const cells = TASTE_INDICES.flatMap((row) => TASTE_INDICES.map((column) => tasteFromCell(row, column)));
    expect(cells.map((taste) => historyLevel([at(1, -1, 1)], taste))).toEqual([HISTORY_LEVELS, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(cells.map((taste) => historyLevel([], taste))).toEqual(cells.map(() => 0));
  });
  it('多い順に、回数を添えて読み上げる', () => {
    expect(describeHistory(counts)).toBe('濃い、酸味が 5 回、どちらもちょうどいいが 3 回、薄いが 1 回');
    expect(describeHistory([])).toBe('未記録');
  });
});
