import { ALL_GEAR } from '@/domain/gear';
import type { Brew, BrewConditions, Preset } from '@/domain/types';
import { planPours, type KnownPour } from './plan';
import { suggestNext } from './suggest';
import { recipeDifference } from './suggestModel';

/*
 * 模擬の飲み手で、提案が好みへ近づく速さを測る。乱数の評価の列で、湯温の決まりが守られることも確かめる。
 */

type Recipe = BrewConditions & { pours: KnownPour[] };
type Plan = Pick<Preset, 'waterWeight' | 'pours'>;

/** 投ごとの [注ぎ始め, 注ぎ終わり, 湯（g）] の予定。 */
function presetOf(rows: number[][]): Plan & { pours: KnownPour[] } {
  let total = 0;
  const pours = rows.map(([start, end, water]) => ({ start, end, water: (total += water) }));
  return { waterWeight: total, pours };
}

const FIVE = presetOf([[0, 15, 60], [45, 60, 60], [90, 105, 60], [130, 145, 60], [165, 180, 60]]);
const FIRST: Recipe = { beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 90, pours: FIVE.pours };
/** この杯数のあとに替えるプリセット（3 投、5 投）。湯の合計は変えない。 */
const SWITCHES: Record<number, Plan> = {
  4: presetOf([[0, 15, 60], [45, 70, 120], [100, 125, 120]]),
  7: presetOf([[0, 15, 58], [45, 60, 58], [90, 105, 58], [130, 145, 58], [165, 180, 58]]),
};

/** 飲み手が前提にする、1 目盛りの効き目（濃さ、苦味）。並びは挽き目、湯温、注湯時間、前半の湯、後半の湯。 */
const BASE = [[0.15, 0.35], [0.15, 0.15], [0.1, 0.15], [-0.1, -0.1], [-0.3, 0.2]];

/**
 * 4 例。taste は一杯目の味（濃さ、苦味）、effect は効き目ごとの BASE に対する倍率。
 * other は二人目の感じ方の差、switches は途中でプリセットを替える例。
 */
const EXAMPLES: { taste: number[], effect: number[], other?: number[], switches?: boolean }[] = [
  { taste: [0.1, -1.1], effect: [0.8, 1.2, 1, 1, 1] },
  { taste: [-0.4, -1], effect: [1.2, 1, 1, 1, 1], other: [0.1, 0.9] },
  { taste: [0.8, -0.8], effect: [1, 0.8, 1, 1, 1] },
  { taste: [-0.2, -0.9], effect: [0.9, 1, 1.3, 1, 1.3], switches: true },
];

/** 種 seed の、0 以上 1 未満の乱数の列（mulberry32）。 */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function brewOf(id: number, recipe: Recipe, ratings: number[][]): Brew {
  return {
    ...recipe, id, beanId: 1, startedAt: id, durationSec: 180, notes: '', invites: [],
    tastes: ratings.map(([strength, bias], i) => ({ personId: i + 1, notes: '', taste: { strength, bias } })),
  };
}

/** 味（濃さと苦味）の点数。 */
const score = ([strength, bias]: number[]) => Math.max(0, 100 - 50 * (strength ** 2 + bias ** 2));
const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

/** 例の飲み手が、淹れ方 recipe で感じる味。二人の例は 2 人分。 */
function tastesOf({ taste, effect, other }: (typeof EXAMPLES)[number], recipe: Recipe): number[][] {
  const x = recipeDifference(FIRST, recipe);
  const own = taste.map((v, axis) => v + x.reduce((sum, d, i) => sum + d * BASE[i][axis] * effect[i], 0));
  return other ? [own, own.map((v, axis) => v + other[axis])] : [own];
}

/** 例を 1 回、10 杯淹れて、杯ごとの点数を返す。評価は、感じる味に標準偏差 0.3 のぶれを足して、−1、0、＋1 にする。 */
function drink(example: (typeof EXAMPLES)[number], next: () => number): number[] {
  const rate = (v: number) => {
    const noise = Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
    return Math.max(-1, Math.min(1, Math.round(v + 0.3 * noise))) + 0;
  };
  let recipe = FIRST;
  let preset: Plan | null = example.switches ? FIVE : null;
  const brews: Brew[] = [];
  return Array.from({ length: 10 }, (_, cup) => {
    const tastes = tastesOf(example, recipe);
    brews.push(brewOf(cup, recipe, tastes.map((taste) => taste.map(rate))));
    let origin: BrewConditions | undefined;
    const to = example.switches ? SWITCHES[cup + 1] : undefined;
    if (to) {
      const { beanWeight, waterWeight, grind, waterTemp } = recipe;
      preset = { waterWeight, pours: planPours(to.pours, to.waterWeight, waterWeight) };
      origin = { beanWeight, waterWeight, grind, waterTemp };
    }
    // アプリの提案どおりに淹れる。注ぎ方は、プリセットを選んでいればその予定、なければ提案の予定で、変えなければ前回のまま。
    const { conditions, plan } = suggestNext(brews, 1, preset, ALL_GEAR, origin)!;
    const pours = preset ? planPours(preset.pours, preset.waterWeight, conditions.waterWeight) : plan ?? recipe.pours;
    recipe = { ...conditions, pours: pours as KnownPour[] };
    return mean(tastes.map(score));
  });
}

describe('模擬の飲み手', () => {
  /** 例ごと、杯ごとの、201 回の点数の平均。 */
  const averages = EXAMPLES.map((example, k) => {
    const runs = Array.from({ length: 201 }, (_, run) => drink(example, random(100003 + k * 1009 + run)));
    return runs[0].map((_, cup) => mean(runs.map((scores) => scores[cup])));
  });

  it.each([[3, 70], [5, 80], [10, 90]])('4 例の平均は、%i 杯目で %i 点以上', (cup, goal) => {
    expect(mean(averages.map((scores) => scores[cup - 1]))).toBeGreaterThanOrEqual(goal);
  });
});

describe('湯温', () => {
  it('濃いか苦い一杯のあとは上げず、上げて行き過ぎた湯温は、ひとつ前の評価のある一杯まで戻す', () => {
    const next = random(7);
    const pick = <T,>(values: T[]) => values[Math.floor(next() * values.length)];
    const count = { hot: 0, raised: 0, over: 0, kept: 0 };
    for (let run = 0; run < 300; run++) {
      const gear = { grinder: next() < 0.75, thermometer: next() < 0.9 };
      const { pours } = FIVE;
      let recipe: Recipe = { beanWeight: 18, waterWeight: 300, grind: pick([1, 18, null]), waterTemp: pick([90, 98, null]), pours };
      let preset: Plan | null = null;
      const brews: Brew[] = [];
      for (let cup = 0; cup < 10; cup++) {
        // 評価は、なし、1 人、2 人のどれか。
        const ratings = Array.from({ length: pick([0, 1, 1, 1, 2, 2]) }, () => [pick([-1, 0, 0, 1]), pick([-1, 0, 1])]);
        brews.push(brewOf(cup, recipe, ratings));
        // ときどき、湯温の高いか低いプリセットを選ぶ。
        let origin: BrewConditions | undefined;
        if (next() < 0.1) {
          preset = { waterWeight: 300, pours };
          const { beanWeight, waterWeight, grind } = recipe;
          origin = { beanWeight, waterWeight, grind, waterTemp: pick([84, 96]) };
        }
        const suggestion = suggestNext(brews, 1, preset, gear, origin);
        const start = origin ?? recipe;
        const to = suggestion?.conditions ?? start;
        const move = suggestion?.move?.field === 'waterTemp' ? suggestion.move.delta : 0;
        if (suggestion && ratings.some((rating) => rating.some((v) => v > 0))) {
          count.hot++;
          const limit = Math.min(start.waterTemp ?? Infinity, recipe.waterTemp ?? Infinity);
          if (move > 0 || (gear.thermometer && (to.waterTemp ?? 0) > limit)) count.raised++;
          const before = brews.slice(0, -1).filter((b) => b.tastes.length > 0).at(-1)?.waterTemp;
          if (gear.thermometer && before != null && recipe.waterTemp !== null && recipe.waterTemp > before) {
            count.over++;
            if (origin ? !(to.waterTemp! <= before) : to.waterTemp !== before) count.kept++;
          }
        }
        recipe = { ...to, pours: (preset ? planPours(preset.pours, preset.waterWeight, to.waterWeight) : suggestion?.plan ?? recipe.pours) as KnownPour[] };
        // ときどき、湯温を手で変えるか、入力しない。
        if (next() < 0.3) recipe.waterTemp = next() < 0.1 ? null : Math.max(80, Math.min(99, (recipe.waterTemp ?? 90) + pick([-2, 1, 2, 3])));
      }
    }
    expect(count.hot).toBeGreaterThan(0);
    expect(count.over).toBeGreaterThan(0);
    expect(count).toMatchObject({ raised: 0, kept: 0 });
  });
});
