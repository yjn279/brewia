export type TasteValue = { strength: number; bias: number };
// 行か列の 3 つの太さの比。
export type TasteTracks = readonly [number, number, number];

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

// 行と列の太さの比。value の行と列は chosen、触れている所（touched）の行と列は touch、ほかは 1。重なる所は chosen にする。
export function tasteTracks({ value, chosen, touched = null, touch = 1 }: {
  value: TasteValue | null; chosen: number; touched?: TasteValue | null; touch?: number;
}): { rows: TasteTracks; columns: TasteTracks } {
  const at = value && tasteCell(value);
  const under = touched && tasteCell(touched);
  const tracks = (axis: 'row' | 'column'): TasteTracks => {
    const weight = (index: number) => (at?.[axis] === index ? chosen : under?.[axis] === index ? touch : 1);
    return [weight(0), weight(1), weight(2)];
  };
  return { rows: tracks('row'), columns: tracks('column') };
}

// 面の 4 つの角丸。3×3 の外側の角にあたる 1 か所だけを outer、ほかを inner にする。
export const tasteCorners = <Radius>(row: number, column: number, outer: Radius, inner: Radius) => ({
  borderTopLeftRadius: row === 0 && column === 0 ? outer : inner,
  borderTopRightRadius: row === 0 && column === 2 ? outer : inner,
  borderBottomLeftRadius: row === 2 && column === 0 ? outer : inner,
  borderBottomRightRadius: row === 2 && column === 2 ? outer : inner,
});

// 全画面と読み上げで共通の言い表し方。外れている軸の語を、濃さ・偏りの順に「、」でつなぐ。
export function describeTaste(value: TasteValue | null): string {
  if (value === null) return '未記録';
  validateTaste(value);
  const strength = value.strength > 0 ? '濃い' : value.strength < 0 ? '薄い' : null;
  const bias = value.bias < 0 ? '酸味' : value.bias > 0 ? '苦味' : null;
  const words = [strength, bias].filter((word) => word !== null);
  return words.length === 0 ? 'どちらもちょうどいい' : words.join('、');
}
