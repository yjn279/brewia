import type { BrewConditions } from '@/domain/types';

export type ConditionField = keyof BrewConditions;

// 抽出条件の項目。並びは画面の並び（左上から右、次の段）で、name は面の上に出す名前、unit は数字に添える単位。
export const conditionFields: readonly { field: ConditionField; name: string; unit: string; hint?: string }[] = [
  { field: 'beanWeight', name: '豆量', unit: 'g' },
  { field: 'waterWeight', name: '湯量', unit: 'g' },
  { field: 'grind', name: '挽き目', unit: 'クリック', hint: '数が小さいほど細かい' },
  { field: 'waterTemp', name: '湯温', unit: '℃' },
];

// 重さ（g）を、一覧の行と読み上げで示す文字。未入力は「-」と「未設定」。
export const weightText = (grams: number | null) => (grams === null ? '-' : `${grams} g`);
export const spokenWeights = ({ beanWeight, waterWeight }: Pick<BrewConditions, 'beanWeight' | 'waterWeight'>) =>
  [['豆', beanWeight], ['湯', waterWeight]].map(([name, grams]) => `${name} ${grams === null ? '未設定' : `${grams} g`}`).join('、');

// 提案が示す、項目の数字の動き。amount は矢印に添える数字で、示さないときは null。
// pending は反映できる変更で、いまの値から見た向きと、反映したあとの値を持つ。
// manual は条件に入らず手元で合わせる変更で、変える量を持つ。blocked はもう動かせないこと。
export type Delta = { direction: 'up' | 'down'; amount: number | null; look: 'pending' | 'manual' | 'blocked' };

// 動きの読み上げ。「17 クリック に下げる」「1 クリック 減らす」「増やす」「これ以上動かせない」。
export function spokenDelta({ direction, amount, look }: Delta, unit: string): string {
  const up = direction === 'up';
  if (look === 'blocked') return 'これ以上動かせない';
  if (look === 'pending') return `${amount} ${unit} に${up ? '上げる' : '下げる'}`;
  return `${amount === null ? '' : `${amount} ${unit} `}${up ? '増やす' : '減らす'}`;
}
