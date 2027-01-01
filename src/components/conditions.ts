import { hasTool } from '@/domain/gear';
import type { BrewConditions, Gear } from '@/domain/types';

export type ConditionField = keyof BrewConditions;

// 抽出条件の項目。並びは画面の並び（左上から右、次の段）で、name は面の上に出す名前、unit は数字に添える単位。
export const conditionFields: readonly { field: ConditionField; name: string; unit: string; hint?: string }[] = [
  { field: 'beanWeight', name: '豆量', unit: 'g' },
  { field: 'waterWeight', name: '湯量', unit: 'g' },
  { field: 'grind', name: '挽き目', unit: 'クリック', hint: '数が小さいほど細かい' },
  { field: 'waterTemp', name: '湯温', unit: '℃' },
];

// 出す欄。持っていない道具の欄は、値がなければ出さない。
export const shownFields = (gear: Gear, conditions: BrewConditions) =>
  conditionFields.filter(({ field }) => hasTool(gear, field) || conditions[field] !== null);

// 条件の面の段の数。欄は 2 列に並べる。
export const conditionRows = (gear: Gear, conditions: BrewConditions): 1 | 2 => (shownFields(gear, conditions).length > 2 ? 2 : 1);

// 重さ（g）を、一覧の行と読み上げで示す文字。未入力は「-」と「未設定」。
export const weightText = (grams: number | null) => (grams === null ? '-' : `${grams} g`);
export const spokenWeights = ({ beanWeight, waterWeight }: Pick<BrewConditions, 'beanWeight' | 'waterWeight'>) =>
  [['豆', beanWeight], ['湯', waterWeight]].map(([name, grams]) => `${name} ${grams === null ? '未設定' : `${grams} g`}`).join('、');

// 提案が示す、項目の数字の動き。from はいまの値で、未入力なら null。
// pending は反映できる変更で、反映したあとの値 to を持つ。manual は条件に入らず手元で合わせる変更で、変える量 change を持つ。
export type Delta = { from: number | null } & ({ look: 'pending'; to: number } | { look: 'manual'; change: number });

// 数字の後ろに出す差。「+2」「−10」。未入力の欄では、反映できる変更は反映したあとの値をそのまま出し、手元で合わせる変更は量に単位を添える。
export function deltaText(delta: Delta, unit: string): string {
  if (delta.look === 'pending' && delta.from === null) return String(delta.to);
  const change = delta.look === 'pending' ? delta.to - delta.from! : delta.change;
  // 小数どうしの引き算の端数を落とす。
  const text = `${change < 0 ? '−' : '+'}${Math.round(Math.abs(change) * 100) / 100}`;
  return delta.look === 'manual' && delta.from === null ? `${text} ${unit}` : text;
}

// 動きの読み上げ。「17 クリック に下げる」「17 クリック にする」「1 クリック 減らす」。
export function spokenDelta(delta: Delta, unit: string): string {
  if (delta.look === 'manual') return `${Math.abs(delta.change)} ${unit} ${delta.change > 0 ? '増やす' : '減らす'}`;
  const { from, to } = delta;
  return `${to} ${unit} ${from === null ? 'にする' : to > from ? 'に上げる' : 'に下げる'}`;
}
