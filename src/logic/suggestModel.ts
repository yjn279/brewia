import { SELF_ID } from '@/domain/people';
import type { BrewConditions, PersonTaste, Pour } from '@/domain/types';
import type { PourCurve } from './plan';

type Recipe = BrewConditions & { curve: PourCurve | null }
export type Sample = Recipe & { tastes: readonly PersonTaste[]; pours: readonly Pour[] }

// 1 クリック、1 ℃、豆/湯比の約 3%、注湯時間の約 10%、1 投目の 2.5 ポイントあたりの仮の効果。
// 実測値ではなく、少ない記録から極端な推定をしないための事前平均。
const prior = {
  strength: [-0.45, 0.25, 0.38, 0.4, 0],
  bias: [-0.9, 0.2, -0.09, 0.2, -0.4],
};

function difference(a: number | null, b: number | null, unit?: number) {
  if (a === b) return 0;
  if (a === null || b === null) return NaN;
  return unit ? Math.log(b / a) / unit : b - a;
}

/** from から to への違いを、5 つの影響の単位で表す。比べられない項目は NaN。 */
export function effects(from: Recipe, to: Recipe): number[] {
  return [
    difference(from.grind, to.grind),
    difference(from.waterTemp, to.waterTemp),
    difference(from.beanWeight, to.beanWeight, 0.03) - difference(from.waterWeight, to.waterWeight, 0.03),
    difference(from.curve?.seconds ?? null, to.curve?.seconds ?? null, 0.1),
    difference(from.curve?.segments[0].water ?? null, to.curve?.segments[0].water ?? null) / 0.025,
  ];
}

const axes = ['strength', 'bias'] as const;
type Axis = (typeof axes)[number];

const dot = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0);

/** 評価は 3 段階なので、「ちょうどいい」は中心から 0.5 までの幅、外れた評価は 1 以上のずれとみなす。予測がその中にあれば、予測のままでよい。 */
const observed = (rating: number, predicted: number) =>
  rating === 0 ? Math.min(Math.max(predicted, -0.5), 0.5) : rating * Math.max(1, rating * predicted);

/**
 * 味を「各条件の影響（全員に共通）× 前回の条件からの違い + その人が感じる前回の条件での味（人ごとに 1 つ）」で表す線形モデルを、全員の評価で逐次ベイズ更新する。
 * 評価の分散は 0.5、影響の事前分散は 1/4。前回の条件での味の事前分散は 4、人どうしの共分散はその半分。
 * 豆は日がたつと味が変わり、人の舌も変わるので、味の分散は一杯ごとに 0.25、共分散はその半分を増やし、新しい評価を重く見る。
 * 1 つのカップの全員の評価は、そのカップを反映する前の予測をもとに読み取るので、並び順によらない。
 * 前回と入力の有無や投数が違う実績は使わない。
 * 評価のばらつきから、熱くすると薄く酸っぱくなるような逆の効果を見込まないよう、学んだ影響は初めの向きを越えたら 0 とみなす。初めが 0 の影響は両方の向きを学ぶ。
 * 返す関数は、前回の条件 from から candidate に変えたときの、自分の好みからのずれの見込み。exploring なら、そこから予測の分散を引き、試して分かることが多い案ほど小さくする。
 */
export function learn(history: Sample[], exploring: boolean) {
  const latest = history[history.length - 1];
  const people = [...new Set(history.flatMap((s) => s.tastes.map((t) => t.personId)))];
  const size = prior.strength.length;
  const withTaste = (x: number[], personId: number) => [...x, ...people.map((p) => +(p === personId))];
  const tasteCovariance = (i: number, j: number, variance: number) =>
    i < size || j < size ? 0 : i === j ? variance : variance / 2;
  const mean = { strength: [...prior.strength, ...people.map(() => 0)], bias: [...prior.bias, ...people.map(() => 0)] };
  let covariance: number[][] = mean.strength.map((_, i) =>
    mean.strength.map((_, j) => i === j && i < size ? 0.25 : tasteCovariance(i, j, 4)));
  for (const sample of history) {
    covariance = covariance.map((row, i) => row.map((v, j) => v + tasteCovariance(i, j, 0.25)));
    const x = effects(latest, sample);
    if (sample.pours.length !== latest.pours.length || !x.every(Number.isFinite)) continue;
    const ratings = sample.tastes.map(({ personId, taste }) => {
      const row = withTaste(x, personId);
      const read = (axis: Axis) => observed(taste[axis], dot(mean[axis], row));
      return { row, target: { strength: read('strength'), bias: read('bias') } };
    });
    for (const { row, target } of ratings) {
      const projected = covariance.map((r) => dot(r, row));
      const variance = 0.5 + dot(row, projected);
      const gain = projected.map((v) => v / variance);
      for (const axis of axes) {
        const error = target[axis] - dot(mean[axis], row);
        mean[axis] = mean[axis].map((v, j) => v + gain[j] * error);
      }
      covariance = covariance.map((r, j) => r.map((v, k) => v - gain[j] * projected[k]));
    }
  }

  for (const axis of axes) {
    mean[axis] = mean[axis].map((v, j) => j < size && v * prior[axis][j] < 0 ? 0 : v);
  }

  return (candidate: Recipe, from: Recipe) => {
    const x = withTaste(effects(from, candidate), SELF_ID);
    const loss = dot(mean.strength, x) ** 2 + dot(mean.bias, x) ** 2;
    return exploring ? loss - dot(x, covariance.map((row) => dot(row, x))) : loss;
  };
}
