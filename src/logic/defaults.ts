import { SELF_ID, tasteOf } from '@/domain/people';
import type { Bean, Brew, BrewConditions, Taste } from '@/domain/types';

/** すべて未入力の抽出条件。 */
export const EMPTY_CONDITIONS: Readonly<BrewConditions> = {
  beanWeight: null,
  waterWeight: null,
  grind: null,
  waterTemp: null,
};

function conditionsOf(brew: BrewConditions): BrewConditions {
  return {
    beanWeight: brew.beanWeight,
    waterWeight: brew.waterWeight,
    grind: brew.grind,
    waterTemp: brew.waterTemp,
  };
}

/** 開始時刻が最も新しい抽出。なければ undefined。 */
export function latestBrew(brews: readonly Brew[]): Brew | undefined {
  let latest: Brew | undefined;
  for (const b of brews) {
    if (!latest || b.startedAt > latest.startedAt) latest = b;
  }
  return latest;
}

/** 選んだ豆（豆なしは null で、豆なしの抽出を 1 つの豆のように扱う）の抽出。 */
export function brewsOfBean(brews: readonly Brew[], beanId: number | null): Brew[] {
  return brews.filter((b) => b.beanId === beanId);
}

/** 選んだ豆（豆なしを含む）の前回の抽出の、自分の味わい。未記録は null、抽出がなければ undefined。 */
export function previousTaste(brews: readonly Brew[], beanId: number | null): Taste | null | undefined {
  const previous = latestBrew(brewsOfBean(brews, beanId));
  return previous && tasteOf(previous, SELF_ID);
}

/**
 * 抽出条件の初期値。
 * 1. 選んだ豆（豆なしを含む）の前回の抽出 2. その豆が初めてなら直近の抽出（豆を問わない） 3. すべて未入力
 */
export function defaultConditions(brews: readonly Brew[], beanId: number | null): BrewConditions {
  const source = latestBrew(brewsOfBean(brews, beanId)) ?? latestBrew(brews);
  return conditionsOf(source ?? EMPTY_CONDITIONS);
}

/**
 * 選ぶ豆の初期値（豆なしは null）。
 * 1. 直近の抽出の豆（豆なしもありうる） 2. 抽出がなければ最も新しく登録した豆 3. 豆もなければ豆なし
 */
export function defaultBeanId(beans: readonly Bean[], brews: readonly Brew[]): number | null {
  const latest = latestBrew(brews);
  if (latest) return latest.beanId;
  let newest: Bean | undefined;
  for (const bean of beans) {
    if (!newest || bean.createdAt > newest.createdAt || (bean.createdAt === newest.createdAt && bean.id > newest.id)) newest = bean;
  }
  return newest?.id ?? null;
}
