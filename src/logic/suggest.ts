import { SELF_ID, tasteOf } from '@/domain/people';
import type { Brew, BrewConditions, Pour, Taste } from '@/domain/types';
import { brewsOfBean } from './defaults';
import { dialSpecs, POUR_WATER_STEP, spokenDial, type dialText } from './dial';
import { adjustPours, pourCurve, transferEnd, type PourCurve } from './plan';
import { POUR_STEP_SEC } from './pours';
import { learn, type Recipe, type Sample } from './suggestModel';

export type Suggestion = {
  /** adjust: 1 か所だけ変える案 / keep: この条件を続ける */
  kind: 'adjust' | 'keep'
  /** 反映後の抽出条件。keep のときは前回と同じ。 */
  conditions: BrewConditions
  /** 変えること。keep のときは「この条件を続ける」 */
  change: SuggestedChange
  /** 注ぎ方や総湯量を変えた場合の次回用の予定。 */
  plan?: Pour[]
}

type SuggestedChange = {
  /** 変える内容（読み上げに使う日本語） */
  text: string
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
type PourChange = { more: boolean; end: number } | { more: boolean; to: number }

/** 条件のうち、提案が動かす項目 */
type MoveField = 'beanWeight' | 'waterWeight' | 'grind' | 'waterTemp';

/**
 * 1 つの項目の動き。向きは数値が増える（up）か減る（down）か。
 * amount は動く量（g・クリック・℃）、applied は conditions に反映されているか。
 */
type SuggestedMove = {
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

/** w: 1 か所変える手間。小さいほど選ばれやすく、挽き目、湯温、注ぎ方、豆量と湯量の順になる。pour は注湯時間と配分。 */
const efforts = { grind: 1 / 25, waterTemp: 2 / 25, beanWeight: 7.5 / 25, waterWeight: 7.5 / 25, pour: 3 / 25 };

function describe(field: MoveField, delta: number): string {
  switch (field) {
    case 'grind': return `挽き目を 1 クリック${delta > 0 ? '粗くし' : '細かくし'}`;
    case 'waterTemp': return `湯温を 1 ℃ ${delta > 0 ? '上げ' : '下げ'}`;
    default: return `${field === 'beanWeight' ? '豆量' : '湯量'}を ${Math.abs(delta)} g ${delta > 0 ? '増やし' : '減らし'}`;
  }
}

/**
 * 次に試す案。前回の条件と注ぎ方から、1 か所だけ変える。effort はその手間。
 * plan は注ぎ方や総湯量を変えたあとの予定で、curve はその予定か、予定がなければ前回の注ぎ方。
 */
type Candidate = { conditions: BrewConditions; effort: number; curve: PourCurve | null; plan?: Pour[]; pour?: PourChange }

/** 値のある項目を 1 つだけ、一段下か一段上にした条件。 */
function neighbors(base: BrewConditions) {
  return fields.flatMap((field) => {
    const current = base[field];
    if (current === null) return [];
    const { min, max } = dialSpecs[field];
    const step = steps[field];
    const values = field === 'beanWeight' || field === 'waterWeight'
      ? [(Math.ceil(current / step) - 1) * step, (Math.floor(current / step) + 1) * step]
      : [current - step, current + step];
    return values.filter((v) => v >= min && v <= max).map((value) => ({ field, conditions: { ...base, [field]: value } }));
  }).filter(({ conditions: { beanWeight, waterWeight } }) => beanWeight === null || waterWeight === null || beanWeight < waterWeight);
}

function candidates(base: BrewConditions, curve: PourCurve | null, presetSelected: boolean): Candidate[] {
  // プリセットを選んでいれば注ぎ方はプリセットのとおりなので、条件だけを変える。注ぎ方がわからないときも同じ。
  if (!curve || presetSelected) return neighbors(base).map(({ field, conditions }) => ({ conditions, effort: efforts[field], curve }));
  const planned = (
    conditions: BrewConditions, effort: number, seconds: number, transfer: number, pour?: (plan: Pour[]) => PourChange,
  ): Candidate[] => {
    // 折れ線があるので、湯量は入力済み。
    const grams = conditions.waterWeight!;
    const plan = adjustPours(curve, seconds, grams, transfer);
    return plan ? [{ conditions, effort, curve: pourCurve(plan, grams), plan, pour: pour?.(plan) }] : [];
  };
  const step = Math.round(curve.seconds * 0.1 / POUR_STEP_SEC) * POUR_STEP_SEC;
  return [
    ...neighbors(base).flatMap(({ field, conditions }) =>
      field === 'waterWeight' ? planned(conditions, efforts[field], curve.seconds, 0) : [{ conditions, effort: efforts[field], curve }]),
    ...(step === 0 ? [] : [-step, step]).flatMap((stretch) =>
      planned(base, efforts.pour, curve.seconds + stretch, 0, (plan) => ({ more: stretch > 0, end: plan[plan.length - 1].end! }))),
    ...[-POUR_WATER_STEP, POUR_WATER_STEP].flatMap((transfer) =>
      planned(base, efforts.pour, curve.seconds, transfer, () => ({ more: transfer > 0, to: transferEnd(curve) }))),
  ];
}

/**
 * 手間あたりの改善 (J(0) − J(x)) / w(x) がいちばん大きい案。改善が手間に満たなければ null。同点なら、候補の並びで先の案にする。
 * J(x) は、本人の好みからの見込みのずれの 2 乗から、見込みの分散を引いたもの。外れていれば近づく案が、ちょうどよければまだよく分からない案が小さくなる。
 */
function bestCandidate(history: Sample[], base: BrewConditions, presetSelected: boolean): Candidate | null {
  const predict = learn(history);
  const J = (recipe: Recipe) => {
    const { strength, bias, variance } = predict(recipe);
    return strength ** 2 + bias ** 2 - variance;
  };
  const latest = history[history.length - 1];
  const current = J(latest);
  let best: Candidate | null = null;
  // 改善が手間を超える案だけを選ぶ。
  let score = 1;
  for (const candidate of candidates(base, latest.curve, presetSelected)) {
    const next = (current - J({ ...candidate.conditions, curve: candidate.curve })) / candidate.effort;
    // 計算の丸め誤差ほどの差は、同点とする。
    if (next > score + 1e-9) {
      best = candidate;
      score = next;
    }
  }
  return best;
}

/** 注ぎ方の変更の文。plan は変更したあとの予定。time は時刻の書き方で、画面では dialText（3:40）、読み上げでは spokenDial（3 分 40 秒）。 */
export function describePour(pour: PourChange, plan: readonly Pour[], time: typeof dialText): string {
  if ('end' in pour) return `注ぎ終わりを ${time(dialSpecs.pourTime, pour.end)} に${pour.more ? '遅らせます' : '早めます'}`;
  return `1 投目を ${plan[0].water} g に${pour.more ? '増やし' : '減らし'}、${pour.to} 投目を${pour.more ? '減らします' : '増やします'}`;
}

/** 同じ豆の全員の評価から学び、本人の好みに近づける。本人の前回の評価がなければ null。プリセットを選んでいれば、注ぎ方は変えない。 */
export function suggestNext(brews: readonly Brew[], beanId: number | null, presetSelected = false): Suggestion | null {
  // 同じ時刻の抽出が並んでいても、前回の抽出（latestBrew と同じく、一覧で先のもの）が最後に来る。
  const own = brewsOfBean(brews, beanId).reverse().sort((a, b) => a.startedAt - b.startedAt);
  const latest = own.at(-1);
  const taste = latest && tasteOf(latest, SELF_ID);
  if (!latest || !taste) return null;
  const { beanWeight, waterWeight, grind, waterTemp } = latest;
  const base = { beanWeight, waterWeight, grind, waterTemp };
  const basis = `前回は${pastTaste(taste)}`;
  const history = own.filter((b) => b.tastes.length > 0).map((b) => ({ ...b, curve: pourCurve(b.pours, b.waterWeight) }));
  const best = bestCandidate(history, base, presetSelected);
  if (!best) {
    // 数字がないときは手元で試せる方向だけを伝え、未入力を保つ。
    const field = taste.bias && grind === null ? 'grind' : taste.strength && waterWeight === null ? 'waterWeight' : null;
    if (!field) return { kind: 'keep', conditions: base, change: { text: 'この条件を続けます', basis, applied: true, moves: [] } };
    const delta = field === 'grind' ? taste.bias : taste.strength * steps.waterWeight;
    const text = `${describe(field, delta)}てください`;
    return { kind: 'adjust', conditions: base, change: { text, basis, applied: false, moves: [move(field, delta, false)] } };
  }
  const { conditions, plan, pour } = best;
  if (plan && pour) {
    return { kind: 'adjust', conditions, change: { text: describePour(pour, plan, spokenDial), pour, basis, applied: true, moves: [] }, plan };
  }
  // 注ぎ方の変更でなければ、案が前回から変える条件は 1 項目で、値は両方にある。
  const field = fields.find((f) => conditions[f] !== base[f])!;
  const delta = Number((conditions[field]! - base[field]!).toPrecision(12));
  return { kind: 'adjust', conditions, change: { text: `${describe(field, delta)}ます`, basis, applied: true, moves: [move(field, delta, true)] }, plan };
}
