export type NumberStepOptions = {
  min: number;
  max: number;
  step: number;
  initialValue: number;
};

function decimalPlaces(value: number): number {
  const [coefficient, exponent = '0'] = value.toString().split('e');
  return Math.max(0, (coefficient.split('.')[1]?.length ?? 0) - Number(exponent));
}

export function validateNumberStep(value: number | null, options: NumberStepOptions): void {
  const { min, max, step, initialValue } = options;
  if (![min, max, step, initialValue].every(Number.isFinite) || min > max || step <= 0) {
    throw new RangeError('上下限と初期値は有限の数値、刻み幅は正の数値にしてください。');
  }
  if (initialValue < min || initialValue > max || (value !== null && (!Number.isFinite(value) || value < min || value > max))) {
    throw new RangeError('値と初期値は上下限の範囲内にしてください。');
  }
}

// 小数の刻み幅を整数に変換し、繰り返し操作による端数のずれを防ぐ。
export function stepNumber(value: number | null, direction: -1 | 1, options: NumberStepOptions): number {
  validateNumberStep(value, options);
  const { min, max, step, initialValue } = options;
  if (value === null) return initialValue;
  const numbers = [value, min, max, step];
  const scale = 10 ** Math.max(...numbers.map(decimalPlaces));
  const scaled = numbers.map((number) => Math.round(number * scale));
  if (!scaled.every(Number.isSafeInteger)) throw new RangeError('指定された数値の精度を保って増減できません。');
  const [current, lower, upper, increment] = scaled;
  const next = current + direction * increment;
  if (!Number.isSafeInteger(next)) throw new RangeError('増減後の数値が安全に計算できる範囲を超えています。');
  return Math.min(upper, Math.max(lower, next)) / scale;
}
