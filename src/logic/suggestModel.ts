import type { BrewConditions, PersonTaste } from '@/domain/types';
import { dialStarts } from './dial';
import type { KnownPour } from './plan';

/*
 * 1 つの式で、だれの、どの一杯の評価も表す。濃さと、酸味から苦味の 2 つの軸に同じ式を使う。
 *
 *   y_p = c + d_p + B·x + ε
 *
 * y_p: 人 p の評価（−1、0、+1）
 * c:   カップの味。前回の淹れ方の味のうち、だれが飲んでも同じ部分
 * d_p: 人ごとの差。人 p の好みによる感じ方の違い
 * B:   効き目。淹れ方を変えると味がどう動くか。全員に共通
 * x:   前回の淹れ方からの差（recipeDifference）
 * ε:   ゆらぎ。同じ味でも評価がぶれる分
 *
 * B、c、d_p を 1 つのベクトル θ = (B, c, d_1, d_2, …) にまとめると y = h·θ + ε（h は row）になる。
 * どれも正規分布とみなし、評価 1 件ごとにベイズ更新する。学ぶ抽出 1 杯ごとに、項目の残す割合 k_i で初めの状態へ戻す。
 *   平均 ← 初めの平均 + k_i (平均 − 初めの平均)、共分散 P_ij ← k_i k_j P_ij（対角は + (1 − k_i²) × 初めの分散）
 */

/** 淹れ方。pours は、注ぎ方が分からなければ null。 */
export type Recipe = BrewConditions & { pours: KnownPour[] | null }
export type Sample = Recipe & { tastes: readonly PersonTaste[] }
/** 値がすべて決まっている淹れ方。注ぎ方だけは、分からなければ null。 */
export type FullRecipe = Recipe & Record<keyof BrewConditions, number>

/** 未入力の数字を、始まりの値とみなした淹れ方。 */
export function filled({ beanWeight, waterWeight, grind, waterTemp, pours }: Recipe): FullRecipe {
  return {
    beanWeight: beanWeight ?? dialStarts.beanWeight, waterWeight: waterWeight ?? dialStarts.waterWeight,
    grind: grind ?? dialStarts.grind, waterTemp: waterTemp ?? dialStarts.waterTemp, pours,
  };
}

/**
 * θ の項目ごとの、初めの平均（濃さ strength、酸味から苦味 bias）、初めの分散 variance、一杯ごとに残す割合 keep（残りは初めの状態へ戻る）。
 * B の初めの平均は実測値ではなく、少ない記録から極端な推定をしないための仮の値。
 * 淹れ方と味の関係は変わらないので B はすべて残す。評価は相対的で、好みも豆も少しずつ変わるので、c と d_p は少しずつ戻す。
 */
const effect = (strength: number, bias: number, variance: number) => ({ strength, bias, variance, keep: 1 });
const effects = [ // 並びは x と同じ
  effect(0.15, 0.35, 1 / 20), // 挽き目
  effect(0.15, 0.15, 1 / 20), // 湯温
  effect(0.1, 0.15, 1 / 200), // 注湯時間
  effect(-0.1, -0.1, 1 / 50), // 前半の湯
  effect(-0.3, 0.2, 1 / 50), // 後半の湯
];
const offset = { strength: 0, bias: 0, variance: 1 / 2, keep: 0.97 }; // c と d_p

/** ε の分散。 */
const NOISE = 1 / 3;

/** 後半に注いだ湯（g）。最後の注ぎ終わりを 1 とした、各投の真ん中の時点 u の後半らしさ S(u) = 1 / (1 + e^(5 − 10u)) で、湯を前半と後半に分ける。 */
function lateWater(pours: readonly KnownPour[]): number {
  const seconds = pours[pours.length - 1].end;
  return pours.reduce((sum, { start, end, water }, i) =>
    sum + (water - (pours[i - 1]?.water ?? 0)) / (1 + Math.exp(5 - 5 * (start + end) / seconds)), 0);
}

/** 湯（g）を、豆 18 g あたりに直す。豆と湯の比が同じなら、味も同じとみなすため。 */
const perBeans = (water: number, { beanWeight }: FullRecipe) => water * 18 / beanWeight;

/**
 * x: 細かい向きの挽き目のクリック、湯温の ℃、注湯時間（最後の注ぎ終わり）の 10 秒、豆 18 g あたりの前半の湯の 10 g、後半の湯の 10 g を単位にした差。
 * もとになる値（湯は豆量と湯量）が片方の淹れ方でだけ分からない項目は、比べられないので NaN。どちらも分からない数字は、同じ始まりの値とみなす。
 * どちらかの注ぎ方が分からなければ、むらなく注いだとみなして、湯量の差を前半と後半に半分ずつ分ける。
 */
export function recipeDifference(before: Recipe, after: Recipe): number[] {
  const [from, to] = [filled(before), filled(after)];
  const gap = (difference: number, ...fields: (keyof Recipe)[]) =>
    (fields.every((field) => (before[field] === null) === (after[field] === null)) ? difference : NaN);
  const end = (pours: KnownPour[] | null) => pours?.at(-1)?.end ?? 0;
  const water = perBeans(to.waterWeight, to) - perBeans(from.waterWeight, from);
  const late = from.pours && to.pours ? perBeans(lateWater(to.pours), to) - perBeans(lateWater(from.pours), from) : water / 2;
  return [
    gap(from.grind - to.grind, 'grind'),
    gap(to.waterTemp - from.waterTemp, 'waterTemp'),
    gap((end(to.pours) - end(from.pours)) / 10, 'pours'),
    gap((water - late) / 10, 'beanWeight', 'waterWeight'),
    gap(late / 10, 'beanWeight', 'waterWeight'),
  ];
}

const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0);

/**
 * history の全員の評価から θ を見積もる。前回（history の最後）と比べられない項目のある抽出は使わない。
 * 返す関数は、前回の淹れ方から x だけ変えた一杯の、濃さと、酸味から苦味の評価の見込み。前回の一杯を評価した全員の真ん中を返す。
 */
export function learn(history: readonly Sample[]): (x: readonly number[]) => [strength: number, bias: number] {
  const latest = history[history.length - 1];
  const comparable = history.filter((sample) => recipeDifference(latest, sample).every(Number.isFinite));
  const people = [...new Set(comparable.flatMap(({ tastes }) => tastes.map(({ personId }) => personId)))];
  /** raters の評価の平均を表す h。 */
  const row = (x: readonly number[], raters: readonly PersonTaste[]) =>
    [...x, 1, ...people.map((p) => raters.filter(({ personId }) => personId === p).length / raters.length)];

  const terms = [...effects, offset, ...people.map(() => offset)];
  const mean = { strength: terms.map(({ strength }) => strength), bias: terms.map(({ bias }) => bias) };
  let covariance = terms.map(({ variance }, i) => terms.map((_, j) => (i === j ? variance : 0)));
  const axes = ['strength', 'bias'] as const;
  for (const sample of comparable) {
    for (const rating of sample.tastes) {
      const h = row(recipeDifference(latest, sample), [rating]);
      const projected = covariance.map((r) => dot(r, h));
      const total = dot(h, projected) + NOISE;
      for (const axis of axes) {
        const error = rating.taste[axis] - dot(h, mean[axis]);
        mean[axis] = mean[axis].map((v, i) => v + projected[i] * error / total);
      }
      covariance = covariance.map((r, i) => r.map((v, j) => v - projected[i] * projected[j] / total));
    }
    for (const axis of axes) mean[axis] = mean[axis].map((v, i) => terms[i][axis] + terms[i].keep * (v - terms[i][axis]));
    covariance = covariance.map((r, i) => r.map((v, j) =>
      terms[i].keep * terms[j].keep * v + (i === j ? (1 - terms[i].keep ** 2) * terms[i].variance : 0)));
  }

  return (x) => {
    const h = row(x, latest.tastes);
    return [dot(h, mean.strength), dot(h, mean.bias)];
  };
}
