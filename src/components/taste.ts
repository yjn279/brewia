export type TasteValue = { strength: number; bias: number };

export const TASTE_GRID_SIZE = 3;
const AXIS_LIMIT = 1;

export function validateTaste(value: TasteValue): void {
  if (![value.strength, value.bias].every((axis) => Number.isInteger(axis) && Math.abs(axis) <= AXIS_LIMIT)) {
    throw new RangeError('味わいは両軸とも −1・0・+1 のどれかにしてください。');
  }
}

// 行は上から、列は左から数えた 0 始まりの格子座標。
export function tasteFromCell(row: number, column: number): TasteValue {
  if (![row, column].every((index) => Number.isInteger(index) && index >= 0 && index < TASTE_GRID_SIZE)) {
    throw new RangeError('格子座標は 0 から 2 の整数にしてください。');
  }
  return { strength: AXIS_LIMIT - row, bias: column - AXIS_LIMIT };
}

// 一覧の印、詳細の見出し、マスの読み上げで共通の言い表し方。外れている軸の語を、濃さ・偏りの順に「・」でつなぐ。
export function describeTaste(value: TasteValue | null): string {
  if (value === null) return '味わい未記録';
  validateTaste(value);
  const strength = value.strength > 0 ? '濃い' : value.strength < 0 ? '薄い' : null;
  const bias = value.bias < 0 ? '酸味' : value.bias > 0 ? '苦味' : null;
  const words = [strength, bias].filter((word) => word !== null);
  return words.length === 0 ? 'ちょうどいい' : words.join('・');
}
