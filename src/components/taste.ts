import type { TasteCount } from '@/domain/types';

export type TasteValue = { strength: number; bias: number };

// 味わいの平面の寸法を決めるもの（pt）。word は軸の言葉の大きさ（拡大したあと）と矢印の先までのすき間、clear は矢印の先から丸まで、apart は隣り合う丸どうしのすき間。
type PlaneRule = { word: { width: number; height: number; gap: number }; clear: number; apart: number };

const AXIS_LIMIT = 1;
// 3×3 の行と列の番号。行は上（濃い）から、列は左（酸味）から数える。
export const TASTE_INDICES = [0, 1, 2] as const;

export function validateTaste(value: TasteValue): void {
  if (![value.strength, value.bias].every((axis) => Number.isInteger(axis) && Math.abs(axis) <= AXIS_LIMIT)) {
    throw new RangeError('味わいは両軸とも −1・0・+1 のどれかにしてください。');
  }
}

export const sameTaste = (first: TasteValue | null, second: TasteValue | null) =>
  first === null || second === null ? first === second : first.strength === second.strength && first.bias === second.bias;

export function tasteFromCell(row: number, column: number): TasteValue {
  if (![row, column].every((index) => (TASTE_INDICES as readonly number[]).includes(index))) {
    throw new RangeError('格子座標は 0 から 2 の整数にしてください。');
  }
  return { strength: AXIS_LIMIT - row, bias: column - AXIS_LIMIT };
}

export function tasteCell(value: TasteValue): { row: number; column: number } {
  validateTaste(value);
  return { row: AXIS_LIMIT - value.strength, column: value.bias + AXIS_LIMIT };
}

// 一辺が side の正方形の真ん中で、同じ長さの 2 本の矢印が交わる平面の寸法。両端の丸が矢印の先に掛からないところまで、丸を大きくする。
// centers は 3 つの行（か列）の中心、edges は押せる範囲の境目（両端を含む 4 つ）で、隣り合う中心の真ん中。words は、正方形の中心から軸の言葉の中心までの、横と縦の長さ。
export function tastePlane({ word, clear, apart }: PlaneRule, side: number) {
  const middle = side / 2;
  const half = middle - word.width - word.gap;
  const disc = (half - clear - apart) / 1.5;
  const pitch = disc + apart;
  return {
    half, disc,
    centers: [middle - pitch, middle, middle + pitch],
    edges: [0, middle - pitch / 2, middle + pitch / 2, side],
    words: { x: half + word.gap + word.width / 2, y: half + word.gap + word.height / 2 },
  };
}

// 全画面と読み上げで共通の言い表し方。外れている軸の語を、濃さ・偏りの順に「、」でつなぐ。
export function describeTaste(value: TasteValue | null): string {
  if (value === null) return '未記録';
  validateTaste(value);
  const strength = value.strength > 0 ? '濃い' : value.strength < 0 ? '薄い' : null;
  const bias = value.bias < 0 ? '酸味' : value.bias > 0 ? '苦味' : null;
  const words = [strength, bias].filter((word) => word !== null);
  return words.length === 0 ? 'どちらもちょうどいい' : words.join('、');
}

// これまでに味わいを選んだ回数。選んだことがなければ 0。
export const tasteCount = (counts: readonly TasteCount[], taste: TasteValue) => counts.find((item) => sameTaste(item.taste, taste))?.count ?? 0;

// これまでの味わいの丸の直径。面積が選んだ回数に比例して見えるよう、いちばん多い回数との比の平方根で決める。一度も選んでいなければ least、いちばん多ければ most。
export function historySize({ least, most }: { least: number; most: number }, counts: readonly TasteCount[], taste: TasteValue): number {
  const top = Math.max(1, ...counts.map(({ count }) => count));
  return least + (most - least) * Math.sqrt(tasteCount(counts, taste) / top);
}

// これまでの味わいの読み上げ。「濃い、酸味が 5 回、どちらもちょうどいいが 3 回」のように、多い順に並べる。
export function describeHistory(counts: readonly TasteCount[]): string {
  if (counts.length === 0) return describeTaste(null);
  return [...counts].sort((first, second) => second.count - first.count).map(({ taste, count }) => `${describeTaste(taste)}が ${count} 回`).join('、');
}
