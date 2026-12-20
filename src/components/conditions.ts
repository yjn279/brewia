import type { BrewConditions } from '@/domain/types';

export type ConditionsForm = {
  beanWeight: string;
  waterWeight: string;
  grind: string;
  waterTemp: string;
  pours: { time: string; water: string }[];
};
export type ConditionsErrors = Partial<Record<keyof ConditionsForm, string>>;
// pourMissing: 注湯の手順に空欄があり、値の誤りではなく未入力で条件にできないとき true。
type ConditionsResult = { valid: true; conditions: BrewConditions } | { valid: false; errors: ConditionsErrors; pourMissing: boolean };

export function conditionsForm(conditions: BrewConditions): ConditionsForm {
  return {
    beanWeight: String(conditions.beanWeight), waterWeight: String(conditions.waterWeight),
    grind: conditions.grind === null ? '' : String(conditions.grind),
    waterTemp: conditions.waterTemp === null ? '' : String(conditions.waterTemp),
    pours: conditions.pours.map(({ time, water }) => ({ time: String(time), water: String(water) })),
  };
}

function numberInput(value: string): number | null {
  const normalized = value.trim().replace(/[０-９]/g, (digit) => String(digit.charCodeAt(0) - '０'.charCodeAt(0))).replace(/．/g, '.');
  if (!normalized) return null;
  if (!/^\d+(\.\d+)?$/.test(normalized)) return NaN;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : NaN;
}

export function validateConditions(form: ConditionsForm): ConditionsResult {
  const errors: ConditionsErrors = {};
  const beanWeight = numberInput(form.beanWeight);
  const waterWeight = numberInput(form.waterWeight);
  const grind = numberInput(form.grind);
  const waterTemp = numberInput(form.waterTemp);
  if (beanWeight === null || !(beanWeight > 0)) errors.beanWeight = '豆量は 0 より大きい数で入力してください。';
  if (waterWeight === null || !(waterWeight > 0)) errors.waterWeight = '湯量は 0 より大きい数で入力してください。';
  if (grind !== null && !(grind >= 0)) errors.grind = '挽き目は 0 以上の数で入力してください。';
  if (waterTemp !== null && !(waterTemp >= 1 && waterTemp <= 100)) errors.waterTemp = '湯温は 1〜100 ℃ で入力してください。';
  const pours: BrewConditions['pours'] = [];
  let pourMissing = false;
  for (const [index, pour] of form.pours.entries()) {
    const time = numberInput(pour.time);
    const water = numberInput(pour.water);
    const previous = pours[index - 1];
    if (time === null || water === null) {
      errors.pours = `${index + 1} 投目の経過秒と累計湯量を入れてください。`;
      pourMissing = true;
      break;
    }
    if (!Number.isSafeInteger(time) || time < 0 || !(water > 0)) {
      errors.pours = `${index + 1} 投目の経過秒は 0 以上の整数、累計湯量は 0 より大きい数で入力してください。`;
      break;
    }
    if (previous && (time <= previous.time || water <= previous.water)) {
      errors.pours = `${index + 1} 投目は、前の手順より経過秒と累計湯量を増やしてください。`;
      break;
    }
    if (waterWeight !== null && water > waterWeight) {
      errors.pours = `${index + 1} 投目の累計湯量を、抽出条件の湯量以下にしてください。`;
      break;
    }
    pours.push({ time, water });
  }
  if (Object.keys(errors).length || beanWeight === null || waterWeight === null) return { valid: false, errors, pourMissing };
  return { valid: true, conditions: { beanWeight, waterWeight, grind, waterTemp, pours } };
}

export type ConditionField = 'beanWeight' | 'waterWeight' | 'grind' | 'waterTemp';
type ConditionFact = { field: ConditionField; label: string; value: string; unit: string | null; spokenValue: string; unset: boolean };

const fact = (field: ConditionField, label: string, value: number | null, unit: string | null = null): ConditionFact =>
  value === null
    ? { field, label, value: '—', unit: null, spokenValue: '未設定', unset: true }
    : { field, label, value: String(value), unit, spokenValue: unit === null ? String(value) : `${value} ${unit}`, unset: false };

// 抽出条件を「項目と値」の組で並べる。値は数と単位に分けて持ち、未設定は unset で示して「—」で出し、「未設定」と読み上げる。
// label は読み上げの項目名。画面では項目をアイコンで示す。
export function conditionFacts(conditions: BrewConditions): ConditionFact[] {
  return [
    fact('beanWeight', '豆', conditions.beanWeight, 'g'),
    fact('waterWeight', '湯', conditions.waterWeight, 'g'),
    fact('grind', '挽き目', conditions.grind),
    fact('waterTemp', '湯温', conditions.waterTemp, '℃'),
  ];
}

// 抽出条件の読み上げ。「豆 15 g、湯 250 g、挽き目 未設定、湯温 未設定」の形。
export function spokenConditions(conditions: BrewConditions): string {
  return conditionFacts(conditions).map(({ label, spokenValue }) => `${label} ${spokenValue}`).join('、');
}
