import type { TasteCount } from '@/domain/types';

export type TasteValue = { strength: number; bias: number };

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

// 味わいの面の寸法を決めるもの（pt）。inset は面の端から矢印の先まで、aside は矢印の線から軸の言葉まで、clear は軸の言葉から丸まで、apart は隣り合う丸どうしのすき間。
// word は軸の言葉の大きさ（拡大したあと）。
type PlaneRule = { word: { width: number; height: number }; inset: number; aside: number; clear: number; apart: number };

// 一辺が side の面の真ん中で、同じ長さの 2 本の矢印が交わる平面の寸法。軸の言葉は、矢印の先の脇（縦の矢印は右、横の矢印は下）に置く。
// disc は丸の直径で、左右の端の丸が、下の軸の言葉に触れないところまで大きくする。centers は 3 つの行（か列）の中心、edges は押せる範囲の境目（両端を含む 4 つ）で、隣り合う中心の真ん中。
// half は矢印の半分の長さ、words は軸の言葉の中心。
export function tastePlane({ word, inset, aside, clear, apart }: PlaneRule, side: number) {
  const middle = side / 2;
  // 左の端の丸の中心（middle − 直径 − apart、高さは middle）から、左の言葉の右上の角までの長さが、半径 + clear になる半径を求める。
  const room = middle - apart - inset - word.width;
  const base = 2 * room + clear;
  const radius = (base - Math.sqrt(base ** 2 - 3 * (room ** 2 + aside ** 2 - clear ** 2))) / 3;
  const pitch = 2 * radius + apart;
  const along = { x: aside + word.width / 2, y: aside + word.height / 2 };
  const end = { x: inset + word.width / 2, y: inset + word.height / 2 };
  return {
    half: middle - inset, disc: 2 * radius,
    centers: [middle - pitch, middle, middle + pitch],
    edges: [0, middle - pitch / 2, middle + pitch / 2, side],
    words: {
      strong: { x: middle + along.x, y: end.y }, weak: { x: middle + along.x, y: side - end.y },
      sour: { x: end.x, y: middle + along.y }, bitter: { x: side - end.x, y: middle + along.y },
    },
  };
}

// spot にいちばん近い味わい。centers は 3 つの行（か列）の中心。
export function nearestTaste(centers: readonly number[], spot: { x: number; y: number }): TasteValue {
  const nearest = (at: number) => centers.reduce((best, center, index) => (Math.abs(center - at) < Math.abs(centers[best] - at) ? index : best), 0);
  return tasteFromCell(nearest(spot.y), nearest(spot.x));
}

// 直径 disc の丸の中に、高さ line の名前を count 行並べたときの、行の幅。いちばん狭い上下の端の行に合わせる。
export const nameWidth = (disc: number, line: number, count: number) => 2 * Math.sqrt(Math.max(0, (disc / 2) ** 2 - ((count * line) / 2) ** 2));

// 直径 disc の丸の中に並べられる名前の行数。どの行にも幅 least の名前が入る、most 以下のいちばん大きい数（少なくとも 1）。
export function nameRows(disc: number, line: number, { most, least }: { most: number; least: number }): number {
  let count = most;
  while (count > 1 && nameWidth(disc, line, count) < least) count -= 1;
  return count;
}

// 1 つの丸に並べる名前。most 行までは全員を並べ、入らなければ、選んでいる人を必ず残して、残りの人数を最後の行にまとめる。並びは渡した順。
export function namesInDisc<Person>(people: readonly Person[], selected: Person, most: number): { shown: Person[]; rest: number } {
  if (people.length <= most) return { shown: [...people], rest: 0 };
  const first = people.includes(selected) ? [selected, ...people.filter((person) => person !== selected)] : people;
  const kept = first.slice(0, Math.max(1, most - 1));
  return { shown: people.filter((person) => kept.includes(person)), rest: people.length - kept.length };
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
