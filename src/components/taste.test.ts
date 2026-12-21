import { describeTaste, nearestAngle, sameTaste, spokenTasteState, tasteAfterRelease, tasteAfterTap, tasteCenter, tasteFromCell, tasteFromPoint, tastePolar, validateTaste, type TasteValue } from './taste';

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

describe('指の位置からいちばん近い位置', () => {
  const size = 300;
  it.each([
    [50, 50, { strength: 1, bias: -1 }], [150, 50, { strength: 1, bias: 0 }], [250, 50, { strength: 1, bias: 1 }],
    [50, 150, { strength: 0, bias: -1 }], [150, 150, { strength: 0, bias: 0 }], [250, 150, { strength: 0, bias: 1 }],
    [50, 250, { strength: -1, bias: -1 }], [150, 250, { strength: -1, bias: 0 }], [250, 250, { strength: -1, bias: 1 }],
  ])('9 区画の中心 (%s, %s) は %j', (x, y, expected) => {
    expect(tasteFromPoint(x, y, size, size)).toEqual(expected);
    expect(tasteCenter(expected, size, size)).toEqual({ x, y });
  });

  it('境目は右・下の区画に入り、境目の手前は左・上の区画に入る', () => {
    expect(tasteFromPoint(100, 100, size, size)).toEqual({ strength: 0, bias: 0 });
    expect(tasteFromPoint(99.9, 99.9, size, size)).toEqual({ strength: 1, bias: -1 });
    expect(tasteFromPoint(200, 200, size, size)).toEqual({ strength: -1, bias: 1 });
    expect(tasteFromPoint(199.9, 199.9, size, size)).toEqual({ strength: 0, bias: 0 });
    expect(tasteFromPoint(0, 0, size, size)).toEqual({ strength: 1, bias: -1 });
    expect(tasteFromPoint(size, size, size, size)).toEqual({ strength: -1, bias: 1 });
  });

  it('図の外の指は、いちばん近い縁の区画に入る', () => {
    expect(tasteFromPoint(-80, -80, size, size)).toEqual({ strength: 1, bias: -1 });
    expect(tasteFromPoint(150, -500, size, size)).toEqual({ strength: 1, bias: 0 });
    expect(tasteFromPoint(900, 150, size, size)).toEqual({ strength: 0, bias: 1 });
    expect(tasteFromPoint(-1, 900, size, size)).toEqual({ strength: -1, bias: -1 });
  });

  it('縦横の大きさが違っても、それぞれの軸で 3 等分する', () => {
    expect(tasteFromPoint(10, 250, 30, 300)).toEqual({ strength: -1, bias: 0 });
    expect(tasteCenter({ strength: -1, bias: 0 }, 30, 300)).toEqual({ x: 15, y: 250 });
  });

  it.each([[NaN, 0, size, size], [0, Infinity, size, size], [0, 0, 0, size], [0, 0, size, -1], [0, 0, NaN, size]])('無効な値 (%s, %s, %s, %s) を拒否する', (x, y, width, height) => {
    expect(() => tasteFromPoint(x, y, width, height)).toThrow(RangeError);
  });

  it('位置の中心は無効な味わいと大きさを拒否する', () => {
    expect(() => tasteCenter({ strength: 2, bias: 0 }, size, size)).toThrow(RangeError);
    expect(() => tasteCenter({ strength: 0, bias: 0 }, 0, size)).toThrow(RangeError);
  });
});

describe('図の中心から見た点の位置', () => {
  it('中心からの距離と、右を 0 として時計回りの角を返す', () => {
    expect(tastePolar(150, 150, 300, 300)).toEqual({ length: 0, angle: 0 });
    expect(tastePolar(250, 150, 300, 300)).toEqual({ length: 100, angle: 0 });
    expect(tastePolar(150, 250, 300, 300)).toEqual({ length: 100, angle: Math.PI / 2 });
    expect(tastePolar(50, 150, 300, 300)).toEqual({ length: 100, angle: Math.PI });
    expect(tastePolar(150, 50, 300, 300)).toEqual({ length: 100, angle: -Math.PI / 2 });
  });

  it('9 つの位置の中心は、角と距離から元の位置に戻る', () => {
    for (const row of [0, 1, 2]) {
      for (const column of [0, 1, 2]) {
        const center = tasteCenter(tasteFromCell(row, column), 264, 264);
        const { length, angle } = tastePolar(center.x, center.y, 264, 264);
        expect(132 + length * Math.cos(angle)).toBeCloseTo(center.x, 9);
        expect(132 + length * Math.sin(angle)).toBeCloseTo(center.y, 9);
      }
    }
  });

  it('無効な値を拒否する', () => {
    expect(() => tastePolar(NaN, 0, 300, 300)).toThrow(RangeError);
    expect(() => tastePolar(0, 0, 0, 300)).toThrow(RangeError);
  });
});

describe('向きを変えるときの角', () => {
  it.each([
    [0, Math.PI / 2, Math.PI / 2],
    [0, -Math.PI / 2, -Math.PI / 2],
    [Math.PI * 0.9, -Math.PI * 0.9, Math.PI * 1.1],
    [-Math.PI * 0.9, Math.PI * 0.9, -Math.PI * 1.1],
    [4 * Math.PI, 0, 4 * Math.PI],
    [4 * Math.PI + 0.1, -0.1, 4 * Math.PI - 0.1],
  ])('%s から %s へは %s', (from, to, expected) => {
    expect(nearestAngle(from, to)).toBeCloseTo(expected, 9);
  });

  it('無効な角を拒否する', () => {
    expect(() => nearestAngle(NaN, 0)).toThrow(RangeError);
    expect(() => nearestAngle(0, Infinity)).toThrow(RangeError);
  });
});

describe('押して離したときの選択', () => {
  const size = 300;
  const at = (row: number, column: number) => tasteCenter(tasteFromCell(row, column), size, size);
  const release = (from: TasteValue | null, start: { x: number; y: number }, end: { x: number; y: number }) =>
    tasteAfterRelease({ from, start, end, dragStart: 6, width: size, height: size });
  const cells = [0, 1, 2].flatMap((row) => [0, 1, 2].map((column) => [row, column] as const));

  it.each(cells)('未選択で (%s, %s) をタップするとその位置を選ぶ', (row, column) => {
    expect(release(null, at(row, column), at(row, column))).toEqual(tasteFromCell(row, column));
  });

  it.each(cells)('選んでいる (%s, %s) をもう一度タップすると未選択に戻る', (row, column) => {
    const point = at(row, column);
    expect(release(tasteFromCell(row, column), point, { x: point.x + 5, y: point.y })).toBeNull();
  });

  it.each(cells)('ほかの位置を選んでいるときに (%s, %s) をタップするとその位置を選ぶ', (row, column) => {
    const other = tasteFromCell((row + 1) % 3, column);
    expect(release(other, at(row, column), at(row, column))).toEqual(tasteFromCell(row, column));
  });

  it.each(cells.filter(([row, column]) => row !== 1 || column !== 1))('中央から (%s, %s) へ引きずって離すとその位置を選ぶ', (row, column) => {
    expect(release(null, at(1, 1), at(row, column))).toEqual(tasteFromCell(row, column));
    expect(release(tasteFromCell(1, 1), at(1, 1), at(row, column))).toEqual(tasteFromCell(row, column));
    expect(release(tasteFromCell(row, column), at(1, 1), at(row, column))).toEqual(tasteFromCell(row, column));
  });

  it.each(cells)('選んでいる (%s, %s) の中で引きずって同じ位置で離すと選んだまま', (row, column) => {
    const point = at(row, column);
    expect(release(tasteFromCell(row, column), point, { x: point.x + 20, y: point.y - 20 })).toEqual(tasteFromCell(row, column));
  });

  it('引きずって元の位置へ戻して離すと、押した区画を選んだまま', () => {
    const selected = tasteFromCell(0, 0);
    expect(release(selected, at(0, 0), at(0, 0))).toBeNull();
    expect(release(selected, at(0, 0), { x: at(0, 0).x + 6, y: at(0, 0).y })).toEqual(selected);
  });

  it('動いた距離が dragStart 未満ならタップ、以上なら引きずり', () => {
    const selected = tasteFromCell(1, 1);
    expect(release(selected, at(1, 1), { x: at(1, 1).x + 5.9, y: at(1, 1).y })).toBeNull();
    expect(release(selected, at(1, 1), { x: at(1, 1).x + 6, y: at(1, 1).y })).toEqual(selected);
  });

  it('タップは押した位置の区画で決まる', () => {
    expect(release(null, { x: 10, y: 290 }, { x: 12, y: 288 })).toEqual(tasteFromCell(2, 0));
  });

  it('引きずりとみなす距離が正でなければ拒否する', () => {
    expect(() => tasteAfterRelease({ from: null, start: at(1, 1), end: at(1, 1), dragStart: 0, width: size, height: size })).toThrow(RangeError);
  });

  it('読み上げのタップも同じ決まり', () => {
    const selected = tasteFromCell(0, 2);
    expect(tasteAfterTap(selected, tasteFromCell(0, 2))).toBeNull();
    expect(tasteAfterTap(selected, tasteFromCell(1, 1))).toEqual(tasteFromCell(1, 1));
    expect(tasteAfterTap(null, tasteFromCell(1, 1))).toEqual(tasteFromCell(1, 1));
  });
});

describe('図のまとまりの読み上げの値', () => {
  const saved = { strength: 1, bias: -1 };
  it('記録済みで変更なし', () => {
    expect(spokenTasteState(saved, { ...saved })).toBe('記録済み、濃い・酸味');
  });
  it('確定前の選択がある', () => {
    expect(spokenTasteState(null, saved)).toBe('未確定、濃い・酸味');
    expect(spokenTasteState(saved, { strength: 0, bias: 0 })).toBe('未確定、ちょうどいい');
  });
  it('どちらもない', () => {
    expect(spokenTasteState(null, null)).toBe('味わい未記録');
  });
  it('記録済みを確定前に未記録に戻した', () => {
    expect(spokenTasteState(saved, null)).toBe('未確定、味わい未記録');
  });
  it('同じ味わいの比べ方は未記録と 0 を区別する', () => {
    expect(sameTaste(null, null)).toBe(true);
    expect(sameTaste(null, { strength: 0, bias: 0 })).toBe(false);
    expect(sameTaste({ strength: 0, bias: 0 }, { strength: 0, bias: 0 })).toBe(true);
  });
});
