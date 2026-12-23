import type { BrewConditions, InputIssue, Pour } from '@/domain/types';
import { pourIssue, type PourIssue } from '@/logic/pours';
import { clockText, parseClock } from '@/logic/timer';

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

// 1 つの欄の数。空欄と、誤りのある値は null。
export function conditionValue(form: ConditionsForm, field: ConditionField): number | null {
  const result = validateConditions(form);
  if (!result.valid && result.errors[field]) return null;
  return numberInput(form[field]);
}

// 投目 1 つ分の欄。注ぎ始め・注ぎ終わりは「分:秒」、累計湯量は g の、入力のままの文字。
export type PourForm = { start: string; end: string; water: string };

// 投目ごとの欄。並びは投目の順。未記録の注ぎ終わりと未入力の累計湯量は空欄。
export function pourForms(pours: readonly Pour[]): PourForm[] {
  return pours.map((pour) => ({ start: clockText(pour.start), end: clockText(pour.end), water: text(pour.water) }));
}

// 投目の読み上げの値。「m:ss から m:ss」、注ぎ終わりが空欄なら「m:ss から」。累計湯量があれば「、累計 x g」を足す。
export function spokenPour(form: PourForm): string {
  const span = `${form.start} から${form.end === '' ? '' : ` ${form.end}`}`;
  return `${span}${form.water === '' ? '' : `、累計 ${form.water} g`}`;
}

type PoursResult = { valid: true; pours: Pour[] } | { valid: false; issue: PourIssue };

const clockIssue = (index: number, field: 'start' | 'end', name: string): PourIssue =>
  ({ index, field, text: '秒は 59 まで', spoken: `${index + 1} 投目の${name}の時刻は、秒を 59 までの「分:秒」で入力してください。` });

// 投目の欄を検査し、投目の並びにする。注ぎ終わりと累計湯量の空欄は未記録（null）、注ぎ始めの空欄は誤り。
// waterWeight は同じ画面の湯量（未入力は null）。誤りは最初の 1 つを、その投目の位置（0 始まり）とどの数字かと一緒に返す。
// times が false なら、時刻の並びの規則は確かめない（pourIssue と同じ）。
export function validatePours(forms: readonly PourForm[], waterWeight: number | null, times = true): PoursResult {
  const next: Pour[] = [];
  for (const [index, form] of forms.entries()) {
    const start = parseClock(form.start);
    if (start === null) return { valid: false, issue: { index, field: 'start', text: '未入力', spoken: `${index + 1} 投目の注ぎ始めの時刻を入力してください。` } };
    if (Number.isNaN(start)) return { valid: false, issue: clockIssue(index, 'start', '注ぎ始め') };
    const end = parseClock(form.end);
    if (end !== null && Number.isNaN(end)) return { valid: false, issue: clockIssue(index, 'end', '注ぎ終わり') };
    const water = numberInput(form.water);
    if (water !== null && !(water > 0)) return { valid: false, issue: { index, field: 'water', text: '0 より大きい数', spoken: `${index + 1} 投目の累計湯量は 0 より大きい数で入力してください。` } };
    next.push({ start, end, water });
  }
  const issue = pourIssue(next, waterWeight, times);
  return issue ? { valid: false, issue } : { valid: true, pours: next };
}

export type ConditionField = 'beanWeight' | 'waterWeight' | 'grind' | 'waterTemp';

// 抽出条件の欄。name は欄の上に出す名前、label は読み上げの名前、unit は単位。
export const conditionFields: { field: ConditionField; name: string; label: string; unit: string }[] = [
  { field: 'beanWeight', name: '豆量', label: '豆量、グラム', unit: 'g' },
  { field: 'waterWeight', name: '湯量', label: '湯量、グラム', unit: 'g' },
  { field: 'grind', name: '挽き目', label: '挽き目、クリック、数が小さいほど細かい', unit: 'クリック' },
  { field: 'waterTemp', name: '湯温', label: '湯温、度', unit: '℃' },
];
