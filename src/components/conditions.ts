import type { BrewConditions } from '@/domain/types';
import type { GearState } from './gear';

export type ConditionField = keyof BrewConditions;

// 抽出条件の項目。並びは画面の並び（左上から右、次の段）で、name は面の上に出す名前、unit は数字に添える単位。
export const conditionFields: readonly { field: ConditionField; name: string; unit: string; hint?: string }[] = [
  { field: 'beanWeight', name: '豆量', unit: 'g' },
  { field: 'waterWeight', name: '湯量', unit: 'g' },
  { field: 'grind', name: '挽き目', unit: 'クリック', hint: '数が小さいほど細かい' },
  { field: 'waterTemp', name: '湯温', unit: '℃' },
];

// 画面に出す項目。器具がない項目（ミルがないときの挽き目、湯温を測れないときの湯温）は、値がなければ出さない。豆量と湯量はいつも出す。
export function shownConditions(conditions: BrewConditions, gear: GearState) {
  const lacking = (field: ConditionField) => typeof gear === 'object' && ((field === 'grind' && !gear.grinder) || (field === 'waterTemp' && !gear.thermometer));
  return conditionFields.filter(({ field }) => conditions[field] !== null || !lacking(field));
}

// 重さ（g）を、一覧の行と読み上げで示す文字。未入力は「-」と「未設定」。
export const weightText = (grams: number | null) => (grams === null ? '-' : `${grams} g`);
export const spokenWeights = ({ beanWeight, waterWeight }: Pick<BrewConditions, 'beanWeight' | 'waterWeight'>) =>
  [['豆', beanWeight], ['湯', waterWeight]].map(([name, grams]) => `${name} ${grams === null ? '未設定' : `${grams} g`}`).join('、');

// 提案が示す、項目の数字の動き。amount は矢印に添える数字。
// pending は反映できる変更で、いまの値から見た向きと、反映したあとの値を持つ。manual は条件に入らず手元で合わせる変更で、変える量を持つ。
export type Delta = { direction: 'up' | 'down'; amount: number; look: 'pending' | 'manual' };

// 動きの読み上げ。「17 クリック に下げる」「1 クリック 減らす」。
export function spokenDelta({ direction, amount, look }: Delta, unit: string): string {
  const up = direction === 'up';
  if (look === 'pending') return `${amount} ${unit} に${up ? '上げる' : '下げる'}`;
  return `${amount} ${unit} ${up ? '増やす' : '減らす'}`;
}
