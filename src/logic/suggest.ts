import { SELF_ID, tasteOf } from '@/domain/people';
import type { Brew, BrewConditions, Taste } from '@/domain/types';
import { brewsOfBean, latestBrew } from './defaults';

/**
 * 提案の数値。すべてここに集める。
 *
 * 向きの前提（一般的な手挽き・電動ミルに合わせる）:
 * - 挽き目は「数値が小さいほど細かい」。細かくする = 数値を下げる、粗くする = 数値を上げる。
 * - 最小の動きは 1 クリック（数値 1）。
 * - 酸味（−1）→ 細かく（抽出を進める）、苦味（+1）→ 粗く（抽出を抑える）。
 */
export const SUGGEST = {
  /** 当てはめに使う、条件の値が異なる記録の最小数 */
  minDistinctConditions: 3,
  /** 当てはめの傾きの絶対値がこれ未満なら不安定とみなす（湯量比 1 あたり / 挽き目 1 クリックあたりの味わいの変化） */
  minSlope: 0.05,
  /** 少数記録方式: 1 回に動かす湯量（g） */
  waterStep: 15,
  /** 少数記録方式: 1 回に動かす挽き目（クリック） */
  grindStep: 1,
  /** 少数記録方式: 補助として 1 回に動かす湯温（℃） */
  tempStep: 1,
  /** 当てはめ方式: 1 回に動かす湯量の上限（g） */
  maxWaterChange: 30,
  /** 当てはめ方式: 1 回に動かす挽き目の上限（クリック） */
  maxGrindChange: 3,
  /** 挽き目の下限（これ未満には細かくしない） */
  minGrind: 0,
  /** 湯温の範囲（℃） */
  minTemp: 1,
  maxTemp: 100,
} as const;

export type Suggestion = {
  /** adjust: 条件を変える案 / keep: この条件を続ける */
  kind: 'adjust' | 'keep'
  /** 反映後の抽出条件。keep のときは前回と同じ。 */
  conditions: BrewConditions
  /** 変更点。keep のときは「この条件を続ける」の 1 件 */
  changes: SuggestedChange[]
}

export type SuggestedChange = {
  /** 変える内容（読み上げに使う日本語） */
  change: string
  /** その根拠（読み上げに使う日本語） */
  basis: string
  /** conditions に反映されているか。false は利用者が手元で変える内容 */
  applied: boolean
  /** 画面が条件の数字の近くに描く、動く項目 */
  moves: SuggestedMove[]
}

/** 条件のうち、提案が動かす項目 */
export type MoveField = 'beanWeight' | 'waterWeight' | 'grind' | 'waterTemp';

/**
 * 1 つの項目の動き。向きは数値が増える（up）か減る（down）か。
 * amount は動く量（g・クリック・℃）で、量を示せないときは null。
 * applied は conditions に反映されているか。blocked はその向きにもう動かせないこと。
 */
export type SuggestedMove = {
  field: MoveField
  direction: 'up' | 'down'
  amount: number | null
  applied: boolean
  blocked: boolean
}

const move = (field: MoveField, delta: number, applied: boolean): SuggestedMove => ({
  field,
  direction: delta > 0 ? 'up' : 'down',
  amount: Math.abs(delta),
  applied,
  blocked: false,
});

type Fit = { slope: number; intercept: number }

/** 最小二乗の直線 y = intercept + slope * x。x が 1 種類しかなければ null。 */
function fitLine(points: { x: number; y: number }[]): Fit | null {
  if (new Set(points.map((p) => p.x)).size < SUGGEST.minDistinctConditions) return null;
  const n = points.length;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  const sxx = points.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  const sxy = points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx };
}

const sign = (v: number) => (v > 0 ? 1 : -1);
const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));

/** 味わいを記録した抽出。当てはめに使う。 */
type TastedBrew = Brew & { taste: Taste };

/** 濃さの軸で変える湯量の差（g）。当てはめが使えなければ null。点には豆量と湯量が入っている記録だけを使う。 */
function fitWaterDelta(tasted: TastedBrew[], beanWeight: number, waterWeight: number, strength: number): number | null {
  const fit = fitLine(tasted.flatMap((b) => (b.beanWeight === null || b.waterWeight === null ? [] : [{ x: b.waterWeight / b.beanWeight, y: b.taste.strength }])));
  // 湯が増える（比が上がる）ほど薄くなるので、傾きは負になるはず
  if (!fit || fit.slope > -SUGGEST.minSlope) return null;
  const targetWater = Math.round((-fit.intercept / fit.slope) * beanWeight);
  const delta = clamp(targetWater - waterWeight, SUGGEST.maxWaterChange);
  // 濃い → 湯を増やす、薄い → 減らす。逆向きなら不安定
  return delta !== 0 && sign(delta) === sign(strength) ? delta : null;
}

/** 味の偏りの軸で変える挽き目の差（クリック）。当てはめが使えなければ null。 */
function fitGrindDelta(tasted: TastedBrew[], latest: Brew, bias: number): number | null {
  if (latest.grind === null) return null;
  const fit = fitLine(tasted.flatMap((b) => (b.grind === null ? [] : [{ x: b.grind, y: b.taste.bias }])));
  // 数値が大きい（粗い）ほど酸味側（負）になるので、傾きは負になるはず
  if (!fit || fit.slope > -SUGGEST.minSlope) return null;
  const target = Math.round(-fit.intercept / fit.slope);
  const delta = clamp(target - latest.grind, SUGGEST.maxGrindChange);
  // 苦味 → 粗く（数値を上げる）、酸味 → 細かく（下げる）。逆向きなら不安定
  return delta !== 0 && sign(delta) === sign(bias) ? delta : null;
}

/** 前回の味わいの、「前回は」に続く言い表し。両方外れていれば「濃くて酸っぱかった」のようにつなぐ。 */
export function pastTaste({ strength, bias }: Taste): string {
  const thick = strength === 0 ? '' : strength > 0 ? '濃' : '薄';
  if (bias === 0) return thick === '' ? 'ちょうどよかった' : `${thick}かった`;
  return `${thick && `${thick}くて`}${bias < 0 ? '酸っぱかった' : '苦かった'}`;
}

const FITTED_BASIS = 'これまでの記録から';

function strengthPart(
  taste: Taste,
  latest: Brew,
  conditions: BrewConditions,
  tasted: TastedBrew[],
): SuggestedChange | null {
  if (taste.strength === 0) return null;
  const { beanWeight, waterWeight } = latest;
  const more = taste.strength > 0;
  const fewBasis = `前回は${pastTaste({ ...taste, bias: 0 })}`;
  // 湯量が未入力なら、向きと量を示して手元で合わせてもらう
  if (waterWeight === null) {
    const delta = sign(taste.strength) * SUGGEST.waterStep;
    return { change: `湯量を ${SUGGEST.waterStep} g ${more ? '増やして' : '減らして'}ください`, basis: fewBasis, applied: false, moves: [move('waterWeight', delta, false)] };
  }
  const fitDelta = beanWeight === null ? null : fitWaterDelta(tasted, beanWeight, waterWeight, taste.strength);
  const basis = fitDelta === null ? fewBasis : FITTED_BASIS;
  const delta = fitDelta ?? sign(taste.strength) * SUGGEST.waterStep;
  const water = waterWeight + delta;
  // 湯を減らして豆より少なくなるときは、豆量を言葉で促す
  if (beanWeight !== null && water <= beanWeight) {
    return { change: '豆量を増やしてください', basis, applied: false, moves: [{ field: 'beanWeight', direction: 'up', amount: null, applied: false, blocked: false }] };
  }
  // 豆量が未入力で、湯を減らすと 0 以下になるときは動かさない
  if (water <= 0) {
    return { change: '湯量はこれ以上減らせません', basis, applied: false, moves: [{ field: 'waterWeight', direction: 'down', amount: null, applied: false, blocked: true }] };
  }
  conditions.waterWeight = water;
  return { change: `湯量を ${Math.abs(delta)} g ${delta > 0 ? '増やします' : '減らします'}`, basis, applied: true, moves: [move('waterWeight', delta, true)] };
}

function biasPart(
  taste: Taste,
  latest: Brew,
  conditions: BrewConditions,
  tasted: TastedBrew[],
): SuggestedChange | null {
  if (taste.bias === 0) return null;
  const fitDelta = fitGrindDelta(tasted, latest, taste.bias);
  const sour = taste.bias < 0;
  const basis = fitDelta === null ? `前回は${pastTaste({ ...taste, strength: 0 })}` : FITTED_BASIS;
  const direction = sour ? '細かく' : '粗く';
  if (latest.grind === null) {
    return { change: `挽き目を ${SUGGEST.grindStep} クリック${direction}してください`, basis, applied: false, moves: [move('grind', sign(taste.bias) * SUGGEST.grindStep, false)] };
  }
  const delta = fitDelta ?? sign(taste.bias) * SUGGEST.grindStep;
  const grind = latest.grind + delta;
  if (grind < SUGGEST.minGrind) {
    return { change: '挽き目はこれ以上細かくできません', basis, applied: false, moves: [{ field: 'grind', direction: 'down', amount: null, applied: false, blocked: true }] };
  }
  conditions.grind = grind;
  const base = `挽き目を ${Math.abs(delta)} クリック${direction}`;
  // 補助の湯温: 酸味 → 上げる、苦味 → 下げる。範囲を外れるときは動かさない
  if (latest.waterTemp !== null) {
    const temp = latest.waterTemp + sign(-taste.bias) * SUGGEST.tempStep;
    if (temp >= SUGGEST.minTemp && temp <= SUGGEST.maxTemp) {
      conditions.waterTemp = temp;
      return {
        change: `${base}し、湯温を ${SUGGEST.tempStep} ℃ ${sour ? '上げます' : '下げます'}`,
        basis,
        applied: true,
        moves: [move('grind', delta, true), move('waterTemp', temp - latest.waterTemp, true)],
      };
    }
  }
  return { change: `${base}します`, basis, applied: true, moves: [move('grind', delta, true)] };
}

/**
 * 選んだ豆の記録から、次の一杯の条件を提案する。他の豆の記録は使わない。豆なし（null）は豆なしの抽出だけを使う。
 * 味わいは自分の味わいだけを使い、一緒に飲んだ人の味わいは使わない。
 * 最新の抽出の味わいが未記録、または抽出がなければ null（提案なし）。
 */
export function suggestNext(brews: readonly Brew[], beanId: number | null): Suggestion | null {
  const own = brewsOfBean(brews, beanId);
  const latest = latestBrew(own);
  const taste = latest && tasteOf(latest, SELF_ID);
  if (!latest || !taste) return null;

  const conditions: BrewConditions = {
    beanWeight: latest.beanWeight,
    waterWeight: latest.waterWeight,
    grind: latest.grind,
    waterTemp: latest.waterTemp,
  };
  if (taste.strength === 0 && taste.bias === 0) {
    return {
      kind: 'keep',
      conditions,
      changes: [{ change: 'この条件を続けます', basis: `前回は${pastTaste(taste)}`, applied: true, moves: [] }],
    };
  }

  const tasted = own.flatMap((b): TastedBrew[] => {
    const ownTaste = tasteOf(b, SELF_ID);
    return ownTaste === null ? [] : [{ ...b, taste: ownTaste }];
  });
  const changes = [
    strengthPart(taste, latest, conditions, tasted),
    biasPart(taste, latest, conditions, tasted),
  ].filter((c): c is SuggestedChange => c !== null);
  return { kind: 'adjust', conditions, changes };
}
