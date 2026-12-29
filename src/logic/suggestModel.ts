import { SELF_ID } from '@/domain/people';
import type { BrewConditions, PersonTaste, Pour } from '@/domain/types';
import type { PourCurve } from './plan';

/*
 * 1 つの式で、だれの、どの一杯の評価も表す。濃さと、酸味から苦味の 2 つの軸に同じ式を使う。
 *
 *   r_p(t) = β·x(t) + c(t) + d_p(t) + ε
 *
 * r_p: 人 p の評価（−1、0、+1）
 * x:   前回の淹れ方からの差（recipeDifference）
 * β:   効き目。淹れ方を変えると味がどう動くか。全員に共通
 * c:   カップの味。前回の淹れ方の味のうち、だれが飲んでも同じ部分
 * d_p: 人ごとの差。人 p の好みによる感じ方の違い
 * ε:   ゆらぎ。同じ味でも評価がぶれる分
 *
 * β、c、d_p を 1 つのベクトル θ = (β, c, d_1, d_2, …) にまとめると r = h·θ + ε（h は row）になる。
 * どれも正規分布とみなし、評価 1 件ごとにベイズ更新する。学ぶ抽出 1 杯ごとに、項目の残す割合 k_i で初めの状態へ戻す。
 *   平均 ← 初めの平均 + k_i (平均 − 初めの平均)、共分散 C_ij ← k_i k_j C_ij（対角は + (1 − k_i²) × 初めの分散）
 */

export type Recipe = BrewConditions & { curve: PourCurve | null }
export type Sample = Recipe & { tastes: readonly PersonTaste[]; pours: readonly Pour[] }

/**
 * θ の項目ごとの、初めの平均（濃さ strength、酸味から苦味 bias）、初めの分散 variance、一杯ごとに残す割合 keep（残りは初めの状態へ戻る）。
 * β の初めの平均は実測値ではなく、少ない記録から極端な推定をしないための一般的な知識の値。
 * 淹れ方と味の関係は変わらないので β はすべて残す。評価は相対的で、好みも豆も少しずつ変わるので、c と d_p は少しずつ戻す。
 */
const effect = (strength: number, bias: number) => ({ strength, bias, variance: 1 / 5, keep: 1 });
const effects = [effect(-0.3, -0.4), effect(0.25, 0.2), effect(0.4, 0.2), effect(0, -0.4), effect(0.38, -0.09)]; // 並びは x と同じ
const offset = { strength: 0, bias: 0, variance: 1 / 2, keep: 0.97 }; // c と d_p

/** ε の分散。 */
const NOISE = 1 / 3;

function gap(from: number | null, to: number | null, unit?: number) {
  if (from === to) return 0;
  if (from === null || to === null) return NaN;
  return unit ? Math.log(to / from) / unit : to - from;
}

/** x: 挽き目のクリック、湯温の ℃、注湯時間の約 10%、1 投目の 2.5 ポイント、豆/湯比の約 3% を単位にした差。比べられない項目は NaN。 */
export function recipeDifference(from: Recipe, to: Recipe): number[] {
  return [
    gap(from.grind, to.grind),
    gap(from.waterTemp, to.waterTemp),
    gap(from.curve?.seconds ?? null, to.curve?.seconds ?? null, 0.1),
    gap(from.curve?.segments[0].water ?? null, to.curve?.segments[0].water ?? null) / 0.025,
    gap(from.beanWeight, to.beanWeight, 0.03) - gap(from.waterWeight, to.waterWeight, 0.03),
  ];
}

const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0);

/**
 * history の全員の評価から θ を見積もる。前回（history の最後）と入力の有無や投数が違う抽出は、比べられないので使わない。
 * 返す関数は、前回の淹れ方を recipe に変えた次の一杯の、本人の評価の見込み（strength、bias）と、その分散（ε を含まない）。
 */
export function learn(history: readonly Sample[]) {
  const latest = history[history.length - 1];
  const comparable = history.filter((sample) =>
    sample.pours.length === latest.pours.length && recipeDifference(latest, sample).every(Number.isFinite));
  const people = [...new Set(comparable.flatMap(({ tastes }) => tastes.map(({ personId }) => personId)))];
  const row = (recipe: Recipe, personId: number) =>
    [...recipeDifference(latest, recipe), 1, ...people.map((p) => +(p === personId))];

  const terms = [...effects, offset, ...people.map(() => offset)];
  const mean = { strength: terms.map(({ strength }) => strength), bias: terms.map(({ bias }) => bias) };
  let covariance = terms.map(({ variance }, i) => terms.map((_, j) => (i === j ? variance : 0)));
  const axes = ['strength', 'bias'] as const;
  for (const sample of comparable) {
    for (const { personId, taste } of sample.tastes) {
      const h = row(sample, personId);
      const projected = covariance.map((r) => dot(r, h));
      const total = dot(h, projected) + NOISE;
      for (const axis of axes) {
        const error = taste[axis] - dot(h, mean[axis]);
        mean[axis] = mean[axis].map((v, i) => v + projected[i] * error / total);
      }
      covariance = covariance.map((r, i) => r.map((v, j) => v - projected[i] * projected[j] / total));
    }
    for (const axis of axes) mean[axis] = mean[axis].map((v, i) => terms[i][axis] + terms[i].keep * (v - terms[i][axis]));
    covariance = covariance.map((r, i) => r.map((v, j) =>
      terms[i].keep * terms[j].keep * v + (i === j ? (1 - terms[i].keep ** 2) * terms[i].variance : 0)));
  }

  return (recipe: Recipe) => {
    const h = row(recipe, SELF_ID);
    return { strength: dot(h, mean.strength), bias: dot(h, mean.bias), variance: dot(h, covariance.map((r) => dot(r, h))) };
  };
}
