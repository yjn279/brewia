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

/**
 * 隣り合う実績の差で両軸の線形モデルを逐次ベイズ更新。観測分散を 1、係数の事前分散を 1/4 とする。
 * 同時に動いた項目は一つの観測として扱い、係数間の共分散も更新する。欠損の出入りや投数の違う対は使わない。
 * 評価のばらつきから、熱くすると薄く酸っぱくなるような逆の効果を見込まないよう、学んだ係数は初めの向きを越えたら 0 とみなす。初めが 0 の係数は両方の向きを学ぶ。
 */
export function learn(history: Sample[]) {
  const mean = { strength: [...prior.strength], bias: [...prior.bias] };
  let covariance: number[][] = prior.strength.map((_, i) => prior.strength.map((_, j) => i === j ? 0.25 : 0));
  for (let i = 1; i < history.length; i++) {
    const from = history[i - 1];
    const to = history[i];
    if (from.pours.length !== to.pours.length) continue;
    const x = effects(from, to);
    if (!x.every(Number.isFinite)) continue;
    const projected = covariance.map((row) => dot(row, x));
    const variance = 1 + dot(x, projected);
    const gain = projected.map((v) => v / variance);
    for (const axis of ['strength', 'bias'] as const) {
      const error = to.taste[axis] - from.taste[axis] - dot(mean[axis], x);
      mean[axis] = mean[axis].map((v, j) => v + gain[j] * error);
    }
    covariance = covariance.map((row, j) => row.map((v, k) => v - gain[j] * projected[k]));
  }

  for (const axis of ['strength', 'bias'] as const) {
    mean[axis] = mean[axis].map((v, j) => v * prior[axis][j] < 0 ? 0 : v);
  }

  const latest = history[history.length - 1];
  const loss = (value: number, delta: number) => (value === 0 ? 3 : 1) * (value + delta) ** 2;
  return (candidate: Recipe, base: Recipe = latest) => {
    const x = effects(base, candidate);
    return loss(latest.taste.strength, dot(mean.strength, x)) + loss(latest.taste.bias, dot(mean.bias, x));
  };
}
