import type { TasteCount } from '@/domain/types';

export type TasteValue = { strength: number; bias: number };

// 3×3 の粒の並び。数値は、正方形の一辺が side のときの長さ。
export type TasteBeads = {
  side: number;
  // 未記録のときの、粒の直径と、3 つの行（か列）の中心。
  even: number;
  evenCenters: readonly number[];
  // 味わいがあるときの、直径（選んだ粒からの行の差・列の差で引く）と、3 つの行（か列）の中心（選んだ行か列の番号で引く）。
  sizes: readonly (readonly number[])[];
  centers: readonly (readonly number[])[];
};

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

// 味わいが value のときの、taste の粒の直径。
export function tasteSize(beads: TasteBeads, value: TasteValue | null, taste: TasteValue): number {
  validateTaste(taste);
  if (value === null) return beads.even;
  validateTaste(value);
  return beads.sizes[Math.abs(value.strength - taste.strength)][Math.abs(value.bias - taste.bias)];
}

// 選んだ行（か列）の番号が chosen のときの、3 つの行（か列）の中心と、押せる範囲の境目（両端を含む 4 つ）。
// 境目は、選んだ行（か列）に並ぶ粒のすき間の真ん中。ふくらんだ粒の端を押しても、隣の粒を押したことにならない。
export function tasteAxis(beads: TasteBeads, chosen: number | null): { centers: readonly number[]; edges: readonly number[] } {
  const centers = chosen === null ? beads.evenCenters : beads.centers[chosen];
  const radius = (index: number) => (chosen === null ? beads.even : beads.sizes[0][Math.abs(index - chosen)]) / 2;
  const edge = (index: number) => (centers[index] + radius(index) + centers[index + 1] - radius(index + 1)) / 2;
  return { centers, edges: [0, edge(0), edge(1), beads.side] };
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

// これまでの味わいの図の、count 回選んだ粒の直径。面積が回数に比例して見えるよう、いちばん多い回数との比の平方根で決める。
export function historySize({ least, most }: { least: number; most: number }, counts: readonly TasteCount[], taste: TasteValue): number {
  const top = Math.max(1, ...counts.map(({ count }) => count));
  return least + (most - least) * Math.sqrt(tasteCount(counts, taste) / top);
}

// これまでの味わいの読み上げ。「濃い、酸味が 5 回、どちらもちょうどいいが 3 回」のように、多い順に並べる。
export function describeHistory(counts: readonly TasteCount[]): string {
  if (counts.length === 0) return describeTaste(null);
  return [...counts].sort((first, second) => second.count - first.count).map(({ taste, count }) => `${describeTaste(taste)}が ${count} 回`).join('、');
}
