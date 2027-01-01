import { readFileSync } from 'node:fs';
import { ALL_GEAR } from '@/domain/gear';
import type { Brew, BrewConditions, Preset } from '@/domain/types';
import page from '../../docs/suggest/next-cup.html';
import { planPours, type KnownPour } from './plan';
import { suggestNext } from './suggest';
import { recipeDifference } from './suggestModel';

/*
 * 模擬の飲み手で、提案が好みへ近づく速さを測る。乱数の評価の列で、湯温の決まりが守られることも確かめる。あわせて、説明ページ（docs/suggest/next-cup.html）の計算と数字が、アプリと同じことを確かめる。
 */

/** 説明ページの淹れ方。p は投ごとの [注ぎ始め, 注ぎ終わり, 湯（g）]。 */
type PageRecipe = { g: number, t: number, b: number, p: number[][] };
/** 説明ページの一杯。r は淹れ方、e は人ごとの評価 [濃さ, 苦味]。 */
type PageCup = { r: PageRecipe, e: number[][] };
/** 説明ページの例。z は次の一杯の出発点を替えたプリセット、u は感じる味、s は点数、a は杯ごとの点数の平均。 */
type Example = { n: string, st: number[], ot: number[] | null, plan: unknown, a: number[], q: (PageCup & { z?: PageRecipe, u: number[][], s: number })[] };

const MODEL: { B0: number[][], next: (history: PageCup[], base: PageRecipe, preset: boolean) => { r: PageRecipe } } =
  new Function(`${page.slice(page.indexOf('const MODEL='), page.indexOf('\n{const E='))};return MODEL;`)();
const EXAMPLES: Example[] = JSON.parse(page.slice(page.indexOf('{const E=') + '{const E='.length, page.indexOf(',$=i=>document')));

/** 例ごとの本当の効き目。初めの値に対する倍率で、並びは挽き目、湯温、注湯時間、前半の湯、後半の湯。 */
const EFFECTS = [[0.8, 1.2, 1, 1, 1], [1.2, 1, 1, 1, 1], [1, 0.8, 1, 1, 1], [0.9, 1, 1.3, 1, 1.3]];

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

const conditionsOf = ({ g, t, b, p }: PageRecipe) => ({ beanWeight: b, waterWeight: p.reduce((sum, [, , water]) => sum + water, 0), grind: g, waterTemp: t });

function poursOf({ p }: PageRecipe): KnownPour[] {
  let total = 0;
  return p.map(([start, end, water]) => ({ start, end, water: (total += water) }));
}

const presetOf = (recipe: PageRecipe) => ({ waterWeight: conditionsOf(recipe).waterWeight, pours: poursOf(recipe) });

function brewOf(id: number, recipe: BrewConditions & { pours: KnownPour[] }, ratings: number[][]): Brew {
  return {
    ...recipe, id, beanId: 1, startedAt: id, durationSec: 180, notes: '', invites: [],
    tastes: ratings.map(([strength, bias], i) => ({ personId: i + 1, notes: '', taste: { strength, bias } })),
  };
}

/**
 * アプリの提案どおりに淹れる、次の一杯。origin は、プリセットを選んだ直後の条件。
 * 注ぎ方は、プリセットを選んでいればその予定、選んでいなければ提案の予定で、変えなければ前回のまま。
 */
function suggested(brews: Brew[], preset: Pick<Preset, 'waterWeight' | 'pours'> | null, origin?: BrewConditions) {
  const { conditions, plan } = suggestNext(brews, 1, preset, ALL_GEAR, origin)!;
  const pours = preset ? planPours(preset.pours, preset.waterWeight, conditions.waterWeight) : plan ?? brews[brews.length - 1].pours;
  return { ...conditions, pours: pours as KnownPour[] };
}

/** 味（濃さと苦味）の点数。 */
const score = ([strength, bias]: number[]) => Math.max(0, 100 - 50 * (strength ** 2 + bias ** 2));
const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

/** k 番目の例の飲み手が、淹れ方 recipe で感じる味。二人の例は 2 人分。 */
function tastesOf(k: number, recipe: BrewConditions & { pours: KnownPour[] }): number[][] {
  const { st, ot, q } = EXAMPLES[k];
  const x = recipeDifference({ ...conditionsOf(q[0].r), pours: poursOf(q[0].r) }, recipe);
  const own = st.map((v, axis) => v + x.reduce((sum, d, i) => sum + d * MODEL.B0[i][axis] * EFFECTS[k][i], 0));
  return ot ? [own, own.map((v, axis) => v + ot[axis])] : [own];
}

/** k 番目の例を 1 回、10 杯淹れて、杯ごとの点数を返す。評価は、感じる味に標準偏差 0.3 のぶれを足して、−1、0、＋1 にする。 */
function drink(k: number, next: () => number): number[] {
  const { plan, q } = EXAMPLES[k];
  const rate = (v: number) => {
    const noise = Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
    return Math.max(-1, Math.min(1, Math.round(v + 0.3 * noise))) + 0;
  };
  let recipe: BrewConditions & { pours: KnownPour[] } = { ...conditionsOf(q[0].r), pours: poursOf(q[0].r) };
  let preset: Pick<Preset, 'waterWeight' | 'pours'> | null = plan ? presetOf(q[0].r) : null;
  const brews: Brew[] = [];
  return q.map((_, cup) => {
    const tastes = tastesOf(k, recipe);
    brews.push(brewOf(cup, recipe, tastes.map((taste) => taste.map(rate))));
    if (cup === q.length - 1) return mean(tastes.map(score));
    // 途中でプリセットを替える例は、4 杯目のあとに 3 投、7 杯目のあとに 5 投を選ぶ。湯の合計は変えない。
    let origin: BrewConditions | undefined;
    if (plan && (cup === 3 || cup === 6)) {
      const to = presetOf(q[cup].z!);
      const { beanWeight, waterWeight, grind, waterTemp } = recipe;
      preset = { waterWeight, pours: planPours(to.pours, to.waterWeight, waterWeight) };
      origin = { beanWeight, waterWeight, grind, waterTemp };
    }
    recipe = suggested(brews, preset, origin);
    return mean(tastes.map(score));
  });
}

/** 例ごと、杯ごとの、201 回の点数の平均。 */
const averages = EXAMPLES.map((_, k) => {
  const runs = Array.from({ length: 201 }, (_, run) => drink(k, random(100003 + k * 1009 + run)));
  return runs[0].map((_, cup) => mean(runs.map((scores) => scores[cup])));
});

describe('模擬の飲み手', () => {
  it.each([[3, 70], [5, 80], [10, 90]])('4 例の平均は、%i 杯目で %i 点以上', (cup, goal) => {
    expect(mean(averages.map((scores) => scores[cup - 1]))).toBeGreaterThanOrEqual(goal);
  });

  it('届かない場面として docs/suggest.md に書いた点数は、計算した値と同じ', () => {
    const doc = readFileSync(`${__dirname}/../../docs/suggest.md`, 'utf8');
    const [x, y] = EXAMPLES[1].ot!;
    expect(doc).toContain(`3 投に替える例の 5 杯目は ${Math.round(averages[3][4])} 点`);
    expect(doc).toContain(`二人の例の 10 杯目は ${Math.round(averages[1][9])} 点`);
    expect(doc).toContain(`${(100 - 50 * ((x / 2) ** 2 + (y / 2) ** 2)).toFixed(1)} 点が上限`);
  });

  it('説明ページの点数は、計算した値と同じ', () => {
    expect(EXAMPLES.map(({ a }) => a)).toEqual(averages.map((scores) => scores.map(Math.round)));
    // ページの平均の行は、丸めた点数から計算する。
    for (const cup of [2, 4, 9]) {
      expect(Math.round(mean(EXAMPLES.map(({ a }) => a[cup])))).toBe(Math.round(mean(averages.map((scores) => scores[cup]))));
    }
  });
});

describe('湯温', () => {
  it('濃いか苦い一杯のあとは上げず、上げて行き過ぎた湯温は、ひとつ前の評価のある一杯まで戻す', () => {
    const next = random(7);
    const pick = <T,>(values: T[]) => values[Math.floor(next() * values.length)];
    const count = { hot: 0, raised: 0, over: 0, kept: 0 };
    for (let run = 0; run < 300; run++) {
      const gear = { grinder: next() < 0.75, thermometer: next() < 0.9 };
      const { pours } = presetOf(EXAMPLES[0].q[0].r);
      let recipe: BrewConditions & { pours: KnownPour[] } = { beanWeight: 18, waterWeight: 300, grind: pick([1, 18, null]), waterTemp: pick([90, 98, null]), pours };
      let preset: Pick<Preset, 'waterWeight' | 'pours'> | null = null;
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

describe('説明ページの計算', () => {
  it('乱数の履歴で、次の淹れ方がアプリと同じ', () => {
    const next = random(4);
    const pick = <T,>(values: T[]) => values[Math.floor(next() * values.length)];
    const pourings = [EXAMPLES[0].q[0].r.p, EXAMPLES[3].q[3].z!.p];
    let overheated = 0;
    for (let k = 0; k < 500; k++) {
      const people = pick([1, 2]);
      const history: PageCup[] = Array.from({ length: pick([1, 2, 4, 6]) }, () => ({
        r: { g: pick([14, 16, 18, 20]), t: pick([88, 90, 92]), b: pick([12, 18]), p: pick(pourings) },
        e: Array.from({ length: people }, () => [pick([-1, 0, 1]), pick([-1, 0, 1])]),
      }));
      const latest = history[history.length - 1];
      const previous = history[history.length - 2];
      if (previous && latest.r.t > previous.r.t && latest.e.some((rating) => rating.some((v) => v > 0))) overheated++;
      const preset = next() < 0.2;
      const brews = history.map(({ r, e }, i) => brewOf(i, { ...conditionsOf(r), pours: poursOf(r) }, e));
      // プリセットの出発点は、前回と違う湯温にする。
      const base = preset ? { ...latest.r, t: pick([84, 96]) } : latest.r;
      const expected = MODEL.next(history, base, preset).r;
      // プリセットを選んでいる間の注ぎ方は予定が決めるので、条件だけを比べる。
      const { pours, ...conditions } = suggested(brews, preset ? presetOf(base) : null, preset ? conditionsOf(base) : undefined);
      expect(conditions).toEqual(conditionsOf(expected));
      if (!preset) expect(pours).toEqual(poursOf(expected));
    }
    // 湯温を上げた直後に、濃いか苦い履歴も比べている。
    expect(overheated).toBeGreaterThan(0);
  });

  it.each(EXAMPLES.map(({ n }, k) => [n, k]))('%s：10 杯の味と点数が模擬の飲み手のもので、次の淹れ方がアプリの提案と同じ', (_, k) => {
    const { plan, q } = EXAMPLES[k];
    const brews: Brew[] = [];
    let preset = plan ? presetOf(q[0].r) : null;
    q.forEach(({ r, e, z, u, s }, cup) => {
      const recipe = { ...conditionsOf(r), pours: poursOf(r) };
      const tastes = tastesOf(k, recipe);
      tastes.flat().forEach((v, i) => expect(v).toBeCloseTo(u.flat()[i], 1));
      expect(Math.round(mean(tastes.map(score)))).toBe(s);
      brews.push(brewOf(cup, recipe, e));
      if (cup === q.length - 1) return;
      if (z) preset = presetOf(z);
      const expected = q[cup + 1].r;
      const { pours, ...conditions } = suggested(brews, preset, z && conditionsOf(z));
      expect(conditions).toEqual(conditionsOf(expected));
      if (!preset) expect(pours).toEqual(poursOf(expected));
    });
  });
});
