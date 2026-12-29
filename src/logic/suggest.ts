import { SELF_ID, tasteOf } from '@/domain/people';
import type { Brew, BrewConditions, Pour, Taste } from '@/domain/types';
import { brewsOfBean } from './defaults';
import { dialSpecs, POUR_WATER_STEP, spokenDial, type dialText } from './dial';
import { adjustPours, pourCurve, transferEnd, type PourCurve } from './plan';
import { POUR_STEP_SEC } from './pours';
import { learn, type Recipe, type Sample } from './suggestModel';

export type Suggestion = {
  /** adjust: 条件を変える案 / keep: この条件を続ける */
  kind: 'adjust' | 'keep'
  /** 反映後の抽出条件。keep のときは前回と同じ。 */
  conditions: BrewConditions
  /** 変更点。keep のときは「この条件を続ける」の 1 件 */
  changes: SuggestedChange[]
  /** 注ぎ方や総湯量を変えた場合の次回用の予定。 */
  plan?: Pour[]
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
  /** 注ぎ方の変更。条件の変更なら付けない。 */
  pour?: PourChange
}

/** 注ぎ方の変更。end は最後の注ぎ終わりを変える秒で、more なら遅らせる。to は 1 投目で増減した分を逆に増減する投目で、more なら 1 投目を増やす。 */
export type PourChange = { more: boolean; end: number } | { more: boolean; to: number }

/** 条件のうち、提案が動かす項目 */
export type MoveField = 'beanWeight' | 'waterWeight' | 'grind' | 'waterTemp';

/**
 * 1 つの項目の動き。向きは数値が増える（up）か減る（down）か。
 * amount は動く量（g・クリック・℃）、applied は conditions に反映されているか。
 */
export type SuggestedMove = {
  field: MoveField
  direction: 'up' | 'down'
  amount: number
  applied: boolean
}

const move = (field: MoveField, delta: number, applied: boolean): SuggestedMove => ({
  field,
  direction: delta > 0 ? 'up' : 'down',
  amount: Math.abs(delta),
  applied,
});

/** 前回の味わいの、「前回は」に続く言い表し。両方外れていれば「濃くて酸っぱかった」のようにつなぐ。 */
export function pastTaste({ strength, bias }: Taste): string {
  const thick = strength === 0 ? '' : strength > 0 ? '濃' : '薄';
  if (bias === 0) return thick === '' ? 'ちょうどよかった' : `${thick}かった`;
  return `${thick && `${thick}くて`}${bias < 0 ? '酸っぱかった' : '苦かった'}`;
}

const steps = { grind: 1, waterTemp: 1, beanWeight: dialSpecs.beanWeight.step, waterWeight: POUR_WATER_STEP };
const fields = Object.keys(steps) as MoveField[];

function describe(field: MoveField, delta: number): string {
  switch (field) {
    case 'grind': return `挽き目を 1 クリック${delta > 0 ? '粗くし' : '細かくし'}`;
    case 'waterTemp': return `湯温を 1 ℃ ${delta > 0 ? '上げ' : '下げ'}`;
    default: return `${field === 'beanWeight' ? '豆量' : '湯量'}を ${Math.abs(delta)} g ${delta > 0 ? '増やし' : '減らし'}`;
  }
}

/** 値のある項目の「そのまま・一段下・一段上」の組み合わせ。noGrinder なら挽き目は動かさない。 */
function combinations(base: BrewConditions, avoidGrind: number | null, noGrinder: boolean) {
  let candidates = [base];
  for (const field of fields) {
    const current = base[field];
    if (current === null || (noGrinder && field === 'grind')) continue;
    const { min, max } = dialSpecs[field];
    const step = steps[field];
    const neighbors = field === 'beanWeight' || field === 'waterWeight'
      ? [(Math.ceil(current / step) - 1) * step, (Math.floor(current / step) + 1) * step]
      : [current - step, current + step];
    const values = neighbors.filter((v) =>
      v >= min && v <= max && !(field === 'grind' && v === avoidGrind));
    candidates = candidates.flatMap((c) => [c, ...values.map((value) => ({ ...c, [field]: value }))]);
  }
  return candidates.filter(({ beanWeight, waterWeight }) => beanWeight === null || waterWeight === null || beanWeight < waterWeight);
}

type Schedule = { curve: PourCurve | null; plan?: Pour[]; transfer: number; stretch: number }

function schedules(curve: PourCurve | null, grams: number | null): Schedule[] {
  if (!curve || !grams) return [{ curve: null, transfer: 0, stretch: 0 }];
  const options: Schedule[] = [];
  const step = Math.round(curve.seconds * 0.1 / POUR_STEP_SEC) * POUR_STEP_SEC;
  for (const stretch of step === 0 ? [0] : [0, -step, step]) {
    for (const transfer of [0, -POUR_WATER_STEP, POUR_WATER_STEP]) {
      if (!stretch && !transfer && grams === curve.grams) {
        options.push({ curve, transfer, stretch });
        continue;
      }
      const plan = adjustPours(curve, curve.seconds + stretch, grams, transfer);
      if (plan) options.push({ curve: pourCurve(plan, grams), plan, transfer, stretch });
    }
  }
  return options;
}

const key = (r: Recipe) => JSON.stringify([r.grind, r.waterTemp, r.beanWeight, r.waterWeight, r.curve]);

function bestRecipe(history: Sample[], base: BrewConditions, curve: PourCurve | null, noGrinder: boolean) {
  const latest = history[history.length - 1];
  const previous = history.at(-2);
  // 隣り合うクリックで酸味と苦味をまたいだら、そのクリックにすぐ戻さない。
  const avoidGrind = previous && latest.taste.bias * previous.taste.bias < 0 ? previous.grind : null;
  const predict = learn(history);
  const start = { ...base, curve };
  const distance = predict(start, start);
  const failed = new Set(history.filter(({ taste }) => taste.strength ** 2 + taste.bias ** 2 >= distance).map(key));
  let best: { conditions: BrewConditions; schedule: Schedule } | undefined;
  let score = distance;
  const plans = new Map<number | null, Schedule[]>();
  for (const conditions of combinations(base, avoidGrind, noGrinder)) {
    const grams = conditions.waterWeight;
    const options = plans.get(grams) ?? schedules(curve, grams);
    plans.set(grams, options);
    const count = fields.filter((field) => conditions[field] !== base[field]).length;
    const cost = (conditions.beanWeight !== base.beanWeight ? 0.4 : 0) + (grams !== base.waterWeight ? 0.2 : 0);
    for (const schedule of options) {
      const n = count + Number(!!schedule.transfer) + Number(!!schedule.stretch);
      const burden = 0.1 * n ** 2 + cost;
      if (!n || burden >= score) continue;
      const recipe = { ...conditions, curve: schedule.curve };
      const loss = predict(recipe, start) + burden;
      if (loss < score && !failed.has(key(recipe))) {
        best = { conditions, schedule };
        score = loss;
      }
    }
  }
  return best;
}

/** 注ぎ方の変更の文。plan は変更したあとの予定。time は時刻の書き方で、画面では dialText（3:40）、読み上げでは spokenDial（3 分 40 秒）。 */
export function describePour(pour: PourChange, plan: readonly Pour[], time: typeof dialText): string {
  if ('end' in pour) return `注ぎ終わりを ${time(dialSpecs.pourTime, pour.end)} に${pour.more ? '遅らせます' : '早めます'}`;
  return `1 投目を ${plan[0].water} g に${pour.more ? '増やし' : '減らし'}、${pour.to} 投目を${pour.more ? '減らします' : '増やします'}`;
}

/** 同じ豆・本人の実績だけで学習する。指定の予定があれば次回の注湯の基準にだけ使う。noGrinder（ミルがない）なら、挽き目を動かす案は出さない。 */
export function suggestNext(brews: readonly Brew[], beanId: number | null, pours?: readonly Pour[], noGrinder = false): Suggestion | null {
  // 同じ時刻の抽出が並んでいても、前回の抽出（latestBrew と同じく、一覧で先のもの）が最後に来る。
  const own = brewsOfBean(brews, beanId).reverse().sort((a, b) => a.startedAt - b.startedAt);
  const latest = own.at(-1);
  const taste = latest && tasteOf(latest, SELF_ID);
  if (!latest || !taste) return null;
  const { beanWeight, waterWeight, grind, waterTemp } = latest;
  const base = { beanWeight, waterWeight, grind, waterTemp };
  const basis = `前回は${pastTaste(taste)}`;
  if (!taste.strength && !taste.bias) {
    return { kind: 'keep', conditions: base, changes: [{ change: 'この条件を続けます', basis, applied: true, moves: [] }] };
  }
  const history = own.flatMap((b) => {
    const rating = tasteOf(b, SELF_ID);
    return rating ? [{ ...b, taste: rating, curve: pourCurve(b.pours, b.waterWeight) }] : [];
  });
  const source = pourCurve(pours ?? latest.pours, waterWeight);
  const best = bestRecipe(history, base, source, noGrinder);
  if (!best) {
    // 数字がないときは手元で試せる方向だけを伝え、未入力を保つ。
    const field = taste.bias && grind === null && !noGrinder ? 'grind' : taste.strength && waterWeight === null ? 'waterWeight' : null;
    if (!field) return null;
    const delta = field === 'grind' ? taste.bias : taste.strength * steps.waterWeight;
    const change = `${describe(field, delta)}てください`;
    return { kind: 'adjust', conditions: base, changes: [{ change, basis, applied: false, moves: [move(field, delta, false)] }] };
  }
  const { conditions, schedule: { stretch, transfer, plan, curve } } = best;
  const changes: SuggestedChange[] = [];
  for (const field of fields) {
    const before = base[field];
    const after = conditions[field];
    if (before === null || after === null || before === after) continue;
    const delta = Number((after - before).toPrecision(12));
    changes.push({ change: `${describe(field, delta)}ます`, basis, applied: true, moves: [move(field, delta, true)] });
  }
  if (plan && curve && source) {
    const pours: PourChange[] = [];
    if (stretch) pours.push({ more: stretch > 0, end: curve.seconds });
    if (transfer) pours.push({ more: transfer > 0, to: transferEnd(source) });
    changes.push(...pours.map((pour) => ({ change: describePour(pour, plan, spokenDial), pour, basis, applied: true, moves: [] })));
  }
  return { kind: 'adjust', conditions, changes, plan };
}
