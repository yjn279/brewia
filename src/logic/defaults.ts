import { SELF_ID, tasteOf } from '@/domain/people';
import type { Bean, Brew, BrewConditions, Gear, Preset, Taste } from '@/domain/types';

/** すべて未入力の抽出条件。 */
export const EMPTY_CONDITIONS: Readonly<BrewConditions> = {
  beanWeight: null,
  waterWeight: null,
  grind: null,
  waterTemp: null,
};

export const ALL_GEAR: Gear = { grinder: true, thermometer: true };

/** 条件の項目を決める道具を持っているか。道具の要らない豆量と湯量は、いつも true。 */
export const isUsable = (field: keyof BrewConditions, gear: Gear): boolean =>
  field === 'grind' ? gear.grinder : field === 'waterTemp' ? gear.thermometer : true;

/** 持っていない道具の値を未入力にしたもの。 */
export const onlyUsable = <Item extends BrewConditions>(item: Item, gear: Gear): Item =>
  ({ ...item, grind: isUsable('grind', gear) ? item.grind : null, waterTemp: isUsable('waterTemp', gear) ? item.waterTemp : null });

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

/** 選んでいるプリセット。なければ null。 */
export function selectedPreset(presets: readonly Preset[]): Preset | null {
  return presets.find((preset) => preset.selected) ?? null;
}

/** 選んでいるプリセットのうち、条件に写す値。持っていない道具の値は写さない。 */
export function presetConditions(presets: readonly Preset[], gear: Gear): BrewConditions | null {
  const preset = selectedPreset(presets);
  return preset && onlyUsable(preset, gear);
}

/** 条件をプリセットの値にする。プリセットで未入力の数字は、もとの条件の値を残す。 */
export function withPreset(conditions: BrewConditions, preset: BrewConditions): BrewConditions {
  return {
    beanWeight: preset.beanWeight ?? conditions.beanWeight,
    waterWeight: preset.waterWeight ?? conditions.waterWeight,
    grind: preset.grind ?? conditions.grind,
    waterTemp: preset.waterTemp ?? conditions.waterTemp,
  };
}

/**
 * 抽出条件の初期値。
 * 1. 選んだ豆（豆なしを含む）の前回の抽出 2. その豆が初めてなら、選んでいるプリセット 3. 直近の抽出（豆を問わない） 4. すべて未入力
 * プリセットで未入力の数字は、3 か 4 の値にする。
 */
export function defaultConditions(brews: readonly Brew[], beanId: number | null, preset: BrewConditions | null = null): BrewConditions {
  const own = latestBrew(brewsOfBean(brews, beanId));
  if (own) return conditionsOf(own);
  const conditions = conditionsOf(latestBrew(brews) ?? EMPTY_CONDITIONS);
  return preset === null ? conditions : withPreset(conditions, preset);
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
