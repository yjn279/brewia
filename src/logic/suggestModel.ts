import type { BrewConditions, Pour, Taste } from '@/domain/types';
import type { PourCurve } from './plan';

export type Recipe = BrewConditions & { curve: PourCurve | null }
export type Sample = Recipe & { taste: Taste; pours: readonly Pour[] }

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

function effects(from: Recipe, to: Recipe): number[] {
  return [
    difference(from.grind, to.grind),
    difference(from.waterTemp, to.waterTemp),
    difference(from.beanWeight, to.beanWeight, 0.03) - difference(from.waterWeight, to.waterWeight, 0.03),
    difference(from.curve?.seconds ?? null, to.curve?.seconds ?? null, 0.1),
    difference(from.curve?.segments[0].water ?? null, to.curve?.segments[0].water ?? null) / 0.025,
  ];
}

const dot = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0);

/** 評価は 3 段階なので、「ちょうどいい」は中心から 0.5 までの幅、外れた評価は 1 以上のずれとみなす。予測がその中にあれば、予測のままでよい。 */
const observed = (rating: number, predicted: number) =>
  rating === 0 ? Math.min(Math.max(predicted, -0.5), 0.5) : rating * Math.max(1, rating * predicted);

/**
 * 前回の条件からの違い x で味を表す線形モデル（各条件の影響と、前回の条件での味）を、すべての実績で逐次ベイズ更新する。
 * 評価の分散は 0.5、影響の事前分散は 1/4、前回の条件での味の事前分散は 4。豆は日がたつと味が変わるので、味の分散は一杯ごとに 0.25 増やし、新しい評価を重く見る。
 * 前回と入力の有無や投数が違う実績は使わない。
 * 評価のばらつきから、熱くすると薄く酸っぱくなるような逆の効果を見込まないよう、学んだ影響は初めの向きを越えたら 0 とみなす。初めが 0 の影響は両方の向きを学ぶ。
 * 返す関数は、from から candidate に変えたときの、好みからのずれの見込み。前回がちょうどよければ、そこから予測の分散を引き、試して分かることが多い案ほど小さくする。
 */
export function learn(history: Sample[]) {
  const latest = history[history.length - 1];
  const taste = prior.strength.length;
  const mean = { strength: [...prior.strength, 0], bias: [...prior.bias, 0] };
  let covariance: number[][] = mean.strength.map((_, i) => mean.strength.map((_, j) => i !== j ? 0 : i === taste ? 4 : 0.25));
  for (const sample of history) {
    covariance[taste][taste] += 0.25;
    const x = [...effects(latest, sample), 1];
    if (sample.pours.length !== latest.pours.length || !x.every(Number.isFinite)) continue;
    const projected = covariance.map((row) => dot(row, x));
    const variance = 0.5 + dot(x, projected);
    const gain = projected.map((v) => v / variance);
    for (const axis of ['strength', 'bias'] as const) {
      const predicted = dot(mean[axis], x);
      const error = observed(sample.taste[axis], predicted) - predicted;
      mean[axis] = mean[axis].map((v, j) => v + gain[j] * error);
    }
    covariance = covariance.map((row, j) => row.map((v, k) => v - gain[j] * projected[k]));
  }

  for (const axis of ['strength', 'bias'] as const) {
    mean[axis] = mean[axis].map((v, j) => v * prior[axis][j] < 0 ? 0 : v);
  }

  const exploring = latest.taste.strength === 0 && latest.taste.bias === 0;
  return (candidate: Recipe, from: Recipe) => {
    const x = [...effects(from, candidate), 1];
    const loss = dot(mean.strength, x) ** 2 + dot(mean.bias, x) ** 2;
    return exploring ? loss - dot(x, covariance.map((row) => dot(row, x))) : loss;
  };
}
