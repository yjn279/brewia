import type { Brew, BrewConditions } from '@/domain/types';

/** 記録が 1 件もないときの抽出条件。挽き目・湯温は未設定、注湯の手順なし。 */
export const APP_DEFAULT_CONDITIONS: Readonly<BrewConditions> = {
  beanWeight: 15,
  waterWeight: 250,
  grind: null,
  waterTemp: null,
  pours: [],
};

function conditionsOf(brew: BrewConditions): BrewConditions {
  return {
    beanWeight: brew.beanWeight,
    waterWeight: brew.waterWeight,
    grind: brew.grind,
    waterTemp: brew.waterTemp,
    pours: brew.pours.map((p) => ({ ...p })),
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

/**
 * 抽出条件の既定値。
 * 1. 選んだ豆の前回の抽出 2. その豆が初めてなら直近の抽出（他の豆） 3. アプリ既定値
 */
export function defaultConditions(brews: readonly Brew[], beanId: number): BrewConditions {
  const source =
    latestBrew(brews.filter((b) => b.beanId === beanId)) ?? latestBrew(brews);
  return conditionsOf(source ?? APP_DEFAULT_CONDITIONS);
}
