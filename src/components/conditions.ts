import type { BrewConditions, InputIssue, Pour } from '@/domain/types';
import { pourIssue, type PourIssue } from '@/logic/pours';

export type ConditionsForm = {
  beanWeight: string;
  waterWeight: string;
  grind: string;
  waterTemp: string;
};
export type ConditionsErrors = Partial<Record<keyof ConditionsForm, InputIssue>>;
type ConditionsResult = { valid: true; conditions: BrewConditions } | { valid: false; errors: ConditionsErrors };

const text = (value: number | null) => (value === null ? '' : String(value));

export function conditionsForm(conditions: BrewConditions): ConditionsForm {
  return {
    beanWeight: text(conditions.beanWeight), waterWeight: text(conditions.waterWeight),
    grind: text(conditions.grind), waterTemp: text(conditions.waterTemp),
  };
}

function numberInput(value: string): number | null {
  const normalized = value.trim().replace(/[０-９]/g, (digit) => String(digit.charCodeAt(0) - '０'.charCodeAt(0))).replace(/．/g, '.');
  if (!normalized) return null;
  if (!/^\d+(\.\d+)?$/.test(normalized)) return NaN;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : NaN;
}

// 空欄は未入力（null）として通し、入力した値の誤りだけを拒否する。
export function validateConditions(form: ConditionsForm): ConditionsResult {
  const errors: ConditionsErrors = {};
  const beanWeight = numberInput(form.beanWeight);
  const waterWeight = numberInput(form.waterWeight);
  const grind = numberInput(form.grind);
  const waterTemp = numberInput(form.waterTemp);
  if (beanWeight !== null && !(beanWeight > 0)) errors.beanWeight = { text: '0 より大きい数', spoken: '豆量は 0 より大きい数で入力してください。' };
  if (waterWeight !== null && !(waterWeight > 0)) errors.waterWeight = { text: '0 より大きい数', spoken: '湯量は 0 より大きい数で入力してください。' };
  if (grind !== null && !(grind >= 0)) errors.grind = { text: '0 以上の数', spoken: '挽き目は 0 以上の数で入力してください。' };
  if (waterTemp !== null && !(waterTemp >= 1 && waterTemp <= 100)) errors.waterTemp = { text: '1〜100 ℃', spoken: '湯温は 1〜100 ℃ で入力してください。' };
  if (Object.keys(errors).length) return { valid: false, errors };
  return { valid: true, conditions: { beanWeight, waterWeight, grind, waterTemp } };
}

// 投目ごとの累計湯量の欄。並びは投目の順。
export function pourWatersForm(pours: readonly Pour[]): string[] {
  return pours.map((pour) => text(pour.water));
}

type PourWatersResult = { valid: true; pours: Pour[] } | { valid: false; issue: PourIssue };

// 投目の累計湯量の欄を検査し、湯量を書き込んだ投目の並びにする。空欄は未入力（null）。注ぎ始め・注ぎ終わりは変えない。
// waterWeight は同じ画面の湯量（未入力は null）。誤りは最初の 1 つを、その投目の位置（0 始まり）と一緒に返す。
export function validatePourWaters(pours: readonly Pour[], waters: readonly string[], waterWeight: number | null): PourWatersResult {
  if (waters.length !== pours.length) throw new Error('投目と累計湯量の欄の数が合いません。');
  const next: Pour[] = [];
  for (const [index, pour] of pours.entries()) {
    const water = numberInput(waters[index]);
    if (water !== null && !(water > 0)) return { valid: false, issue: { index, text: '0 より大きい数', spoken: `${index + 1} 投目の累計湯量は 0 より大きい数で入力してください。` } };
    next.push({ ...pour, water });
  }
  const issue = pourIssue(next, waterWeight);
  return issue ? { valid: false, issue } : { valid: true, pours: next };
}

export type ConditionField = 'beanWeight' | 'waterWeight' | 'grind' | 'waterTemp';

// 条件の入力欄。name は欄の上に出す名前、label は読み上げの名前、unit は欄の中の右に出す単位。
export const conditionInputs: { field: ConditionField; name: string; label: string; unit: string }[] = [
  { field: 'beanWeight', name: '豆量', label: '豆量、グラム', unit: 'g' },
  { field: 'waterWeight', name: '湯量', label: '湯量、グラム', unit: 'g' },
  { field: 'grind', name: '挽き目', label: '挽き目、クリック、数が小さいほど細かい', unit: 'クリック' },
  { field: 'waterTemp', name: '湯温', label: '湯温、度', unit: '℃' },
];
type ConditionFact = { field: ConditionField; label: string; value: string; unit: string | null; spokenValue: string; unset: boolean };

const fact = (field: ConditionField, label: string, value: number | null, unit: string | null = null): ConditionFact =>
  value === null
    ? { field, label, value: '-', unit: null, spokenValue: '未設定', unset: true }
    : { field, label, value: String(value), unit, spokenValue: unit === null ? String(value) : `${value} ${unit}`, unset: false };

// 抽出条件を「項目と値」の組で並べる。値は数と単位に分けて持ち、未設定は unset で示して「-」で出し、「未設定」と読み上げる。
// label は読み上げの項目名。画面では項目をアイコンで示す。
export function conditionFacts(conditions: BrewConditions): ConditionFact[] {
  return [
    fact('beanWeight', '豆', conditions.beanWeight, 'g'),
    fact('waterWeight', '湯', conditions.waterWeight, 'g'),
    fact('grind', '挽き目', conditions.grind, 'クリック'),
    fact('waterTemp', '湯温', conditions.waterTemp, '℃'),
  ];
}

// 抽出条件の読み上げ。「豆 15 g、湯 250 g、挽き目 5 クリック、湯温 未設定」の形。
export function spokenConditions(conditions: BrewConditions): string {
  return conditionFacts(conditions).map(({ label, spokenValue }) => `${label} ${spokenValue}`).join('、');
}
