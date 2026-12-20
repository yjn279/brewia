export type TasteValue = { strength: number; bias: number };

export const TASTE_GRID_SIZE = 3;
const AXIS_LIMIT = 1;

export function validateTaste(value: TasteValue): void {
  if (![value.strength, value.bias].every((axis) => Number.isInteger(axis) && Math.abs(axis) <= AXIS_LIMIT)) {
    throw new RangeError('味わいは両軸とも −1・0・+1 のどれかにしてください。');
  }
}

export const sameTaste = (first: TasteValue | null, second: TasteValue | null) =>
  first === null || second === null ? first === second : first.strength === second.strength && first.bias === second.bias;

// 行は上から、列は左から数えた 0 始まりの格子座標。
export function tasteFromCell(row: number, column: number): TasteValue {
  if (![row, column].every((index) => Number.isInteger(index) && index >= 0 && index < TASTE_GRID_SIZE)) {
    throw new RangeError('格子座標は 0 から 2 の整数にしてください。');
  }
  return { strength: AXIS_LIMIT - row, bias: column - AXIS_LIMIT };
}

function assertArea(width: number, height: number) {
  if (!(Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0)) throw new RangeError('図の大きさは正の数にしてください。');
}

// 図の左上からの指の位置に、いちばん近い位置。図を 3×3 の区画に等分し、指のある区画の位置を返す。
// 境目は右・下の区画に入る。図の外の指は、いちばん近い縁の区画に入る。
export function tasteFromPoint(x: number, y: number, width: number, height: number): TasteValue {
  assertArea(width, height);
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new RangeError('指の位置は有限の数にしてください。');
  const cell = (offset: number, length: number) => Math.min(TASTE_GRID_SIZE - 1, Math.max(0, Math.floor((offset / length) * TASTE_GRID_SIZE)));
  return tasteFromCell(cell(y, height), cell(x, width));
}

// 位置の中心の、図の左上からの距離。
export function tasteCenter(value: TasteValue, width: number, height: number): { x: number; y: number } {
  validateTaste(value);
  assertArea(width, height);
  const column = value.bias + AXIS_LIMIT;
  const row = AXIS_LIMIT - value.strength;
  return { x: ((column + 0.5) * width) / TASTE_GRID_SIZE, y: ((row + 0.5) * height) / TASTE_GRID_SIZE };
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

// 図のまとまりの読み上げの値。saved は保存済みの味わい、value は図でいま選んでいる味わい。
export function spokenTasteState(saved: TasteValue | null, value: TasteValue | null): string {
  if (!sameTaste(saved, value)) return `未確定、${describeTaste(value)}`;
  return value === null ? describeTaste(null) : `記録済み、${describeTaste(value)}`;
}
