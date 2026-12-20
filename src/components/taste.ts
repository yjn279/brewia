export type TasteValue = { strength: number; bias: number };

export const TASTE_GRID_SIZE = 5;
const AXIS_LIMIT = 2;

export function validateTaste(value: TasteValue): void {
  if (![value.strength, value.bias].every((axis) => Number.isInteger(axis) && Math.abs(axis) <= AXIS_LIMIT)) {
    throw new RangeError('味わいは両軸とも −2 から +2 の整数にしてください。');
  }
}

// 行は上から、列は左から数えた 0 始まりの格子座標。
export function tasteFromCell(row: number, column: number): TasteValue {
  if (![row, column].every((index) => Number.isInteger(index) && index >= 0 && index < TASTE_GRID_SIZE)) {
    throw new RangeError('格子座標は 0 から 4 の整数にしてください。');
  }
  return { strength: AXIS_LIMIT - row, bias: column - AXIS_LIMIT };
}

// 座標の原点はパッド左上。右端・下端は最後のマスに含める。
export function tasteFromPoint(x: number, y: number, width: number, height: number): TasteValue {
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0 || x < 0 || y < 0 || x > width || y > height) {
    throw new RangeError('座標は正の大きさを持つパッドの内側にしてください。');
  }
  return tasteFromCell(
    Math.min(TASTE_GRID_SIZE - 1, Math.floor((y / height) * TASTE_GRID_SIZE)),
    Math.min(TASTE_GRID_SIZE - 1, Math.floor((x / width) * TASTE_GRID_SIZE)),
  );
}

export function describeTaste(value: TasteValue | null): string {
  if (value === null) return '味わい未記録';
  validateTaste(value);
  if (value.strength === 0 && value.bias === 0) return 'どちらもちょうどいい';
  const strengths = ['薄い', 'やや薄い', '濃さはちょうどいい', 'やや濃い', '濃い'];
  const biases = ['酸味が強い', 'やや酸味寄り', '酸味と苦味はちょうどいい', 'やや苦味寄り', '苦味が強い'];
  return `${strengths[value.strength + AXIS_LIMIT]}、${biases[value.bias + AXIS_LIMIT]}`;
}
