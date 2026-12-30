import { SELF_ID, tasteOf } from '@/domain/people';
import type { Brew, BrewConditions, Preset, Taste } from '@/domain/types';
import { brewsOfBean } from './defaults';
import { dialSpecs, dialStarts, POUR_WATER_STEP, spokenDial, type dialText } from './dial';
import { knownPours, planPours, scalePours, type KnownPour } from './plan';
import { POUR_STEP_SEC, type PourField } from './pours';
import { learn, recipeDifference, type Recipe } from './suggestModel';

export type Suggestion = {
  /** adjust: 1 か所だけ変える案 / keep: この条件を続ける */
  kind: 'adjust' | 'keep'
  /** 反映後の抽出条件。keep のときは出発点と同じ。 */
  conditions: BrewConditions
  /** 変えること。keep のときは「この条件を続ける」 */
  change: SuggestedChange
  /** 注ぎ方や総湯量を変えた場合の次回用の予定。プリセットを選んでいれば付けない。 */
  plan?: KnownPour[]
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

/**
 * 注ぎ方の変更。index は変える投目（0 始まり）、up は値が増えるか。値そのものは、変更したあとの予定から読む。
 * field が end なら最後の注ぎ終わりに合わせて全体の時刻を、start ならその投の時刻を変える。water ならその投の湯を変え、次の投の湯を逆に同じだけ変える。
 */
type PourChange = { field: PourField; index: number; up: boolean }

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

/** 前回の味わいの、「前回は」に続く言い表し。両方外れていれば「濃くて酸っぱかった」のようにつなぐ。 */
export function pastTaste({ strength, bias }: Taste): string {
  const thick = strength === 0 ? '' : strength > 0 ? '濃' : '薄';
  if (bias === 0) return thick === '' ? 'ちょうどよかった' : `${thick}かった`;
  return `${thick && `${thick}くて`}${bias < 0 ? '酸っぱかった' : '苦かった'}`;
}

function describe(field: MoveField, delta: number): string {
  const amount = Math.abs(delta);
  switch (field) {
    case 'grind': return `挽き目を ${amount} クリック${delta > 0 ? '粗くし' : '細かくし'}`;
    case 'waterTemp': return `湯温を ${amount} ℃ ${delta > 0 ? '上げ' : '下げ'}`;
    default: return `${field === 'beanWeight' ? '豆量' : '湯量'}を ${amount} g ${delta > 0 ? '増やし' : '減らし'}`;
  }
}

/** 注ぎ方の変更の文。plan は変更したあとの予定。time は時刻の書き方で、画面では dialText（3:40）、読み上げでは spokenDial（3 分 40 秒）。 */
export function describePour({ field, index, up }: PourChange, plan: readonly KnownPour[], time: typeof dialText): string {
  const name = `${index + 1} 投目`;
  if (field === 'water') {
    const grams = plan[index].water - (plan[index - 1]?.water ?? 0);
    return `${name}を ${grams} g に${up ? '増やし' : '減らし'}、${index + 2} 投目を${up ? '減らします' : '増やします'}`;
  }
  return `${field === 'end' ? '注ぎ終わり' : name}を ${time(dialSpecs.pourTime, plan[index][field])} に${up ? '遅らせます' : '早めます'}`;
}

/** 値がすべて決まっている淹れ方。注ぎ方だけは、分からなければ null。 */
type FullRecipe = Recipe & Record<MoveField, number>;

/** 動かすところ。effort は動かす手間 λ、turn は s 目盛り動かした淹れ方。変えるのは、条件の field か、注ぎ方の pour。 */
type Lever = { effort: number; turn: (s: number) => FullRecipe } & ({ field: MoveField } | { pour: Omit<PourChange, 'up'> })

/** 小数の刻みを足し重ねた誤差を落とす。 */
const exact = (value: number) => Number(value.toPrecision(12));

/** 出発点 start から動かすところ。並びは、価値が同じなら先に選ぶ順。pouring が false なら、注ぎ方は動かさない。 */
function levers(start: FullRecipe, pouring: boolean): Lever[] {
  // 湯量を変えると、各投の湯も同じ割合で変わる。
  const dial = (field: MoveField, effort: number, step: number): Lever => ({ field, effort, turn: (s) => {
    const recipe = { ...start, [field]: exact(start[field] + step * s) };
    return { ...recipe, pours: recipe.pours && scalePours(recipe.pours, recipe.waterWeight) };
  } });
  return [
    dial('grind', 0.01, -1),
    dial('waterTemp', 0.02, 1),
    dial('waterWeight', 0.03, -10),
    ...(pouring && start.pours ? pourLevers(start, start.pours) : []),
    dial('beanWeight', 0.07, 0.5),
  ];
}

/** 注ぎ方の、動かすところ。注ぎ終わりは 10 秒ずつ、各投の時刻は 5 秒ずつ、各投の湯は 5 g ずつ動かす。 */
function pourLevers(start: FullRecipe, pours: readonly KnownPour[]): Lever[] {
  const lever = (field: PourField, index: number, effort: number, edit: (pour: KnownPour, s: number) => KnownPour): Lever => ({
    pour: { field, index }, effort,
    turn: (s) => ({ ...start, pours: pours.map((pour, i) => (field === 'end' || i === index ? edit(pour, s) : pour)) }),
  });
  const last = pours.length - 1;
  const stretch = (at: number, s: number) => Math.round(at * (1 + 10 * s / pours[last].end) / POUR_STEP_SEC) * POUR_STEP_SEC;
  const earlier = pours.slice(0, last);
  return [
    lever('end', last, 0.04, (pour, s) => ({ ...pour, start: stretch(pour.start, s), end: stretch(pour.end, s) })),
    ...earlier.slice(1).map((_, i) => lever('start', i + 1, 0.05, (pour, s) =>
      ({ ...pour, start: pour.start + POUR_STEP_SEC * s, end: pour.end + POUR_STEP_SEC * s }))),
    // 累計湯量はその投の 1 か所だけが変わり、次の投の湯が逆に同じだけ変わる。
    ...earlier.map((_, i) => lever('water', i, 0.06, (pour, s) => ({ ...pour, water: pour.water - POUR_WATER_STEP * s }))),
  ];
}

/** 提案する範囲の下と上へ、項目ごとにどれだけ外れているか。豆量は湯量より 1 目盛り以上少なく、投の間は 5 秒以上あける。 */
function excess({ beanWeight, waterWeight, grind, waterTemp, pours }: FullRecipe): number[] {
  const ranges: [value: number, min: number, max: number][] = [
    [grind, 1, dialSpecs.grind.max],
    [waterTemp, 80, 99],
    [beanWeight, 8, Math.min(dialSpecs.beanWeight.max, waterWeight - dialSpecs.beanWeight.step)],
    [waterWeight, dialSpecs.waterWeight.min, dialSpecs.waterWeight.max],
    [pours?.at(-1)?.end ?? 0, 0, 360],
    ...(pours ?? []).flatMap(({ start, end, water }, i, all): [number, number, number][] => [
      [water - (all[i - 1]?.water ?? 0), 10, Infinity],
      [end - start, 1, Infinity],
      [start, i === 0 ? 0 : all[i - 1].end + POUR_STEP_SEC, Infinity],
    ]),
  ];
  return ranges.flatMap(([value, min, max]) => [Math.max(0, min - value), Math.max(0, value - max)]);
}

/**
 * 動かすところ a と、0 でない整数の目盛り s のすべての組から、価値 V(a, s) = −miss − λ_a s² がいちばん大きい淹れ方を選ぶ。
 * miss は、好みからの見込みのずれの 2 乗。出発点より範囲の外へ外れる淹れ方は選ばない。同じ条件を続ける（手間なし）より良い組がなければ null。
 */
function choose(candidates: readonly Lever[], start: FullRecipe, miss: (recipe: FullRecipe) => number) {
  const stay = miss(start);
  const limits = excess(start);
  let best: { lever: Lever; recipe: FullRecipe } | null = null;
  let gain = 0;
  for (const lever of candidates) {
    for (const sign of [1, -1]) {
      // 手間がいまのずれ以上になる目盛りは、続けるより良くならない。
      for (let s = sign; lever.effort * s ** 2 < stay; s += sign) {
        const recipe = lever.turn(s);
        const next = stay - miss(recipe) - lever.effort * s ** 2;
        // 計算の丸め誤差ほどの差は同点とし、先の組を残す。
        if (next > gain + 1e-9 && excess(recipe).every((v, i) => v <= limits[i])) {
          best = { lever, recipe };
          gain = next;
        }
      }
    }
  }
  return best;
}

/**
 * 同じ豆の全員の評価から学び、前回の一杯を評価した人の真ん中の好みに近づける。本人の前回の評価がなければ null。
 * conditions は次の一杯の変える前の条件、preset は選んでいるプリセット（なければ null）。
 * プリセットを選んでいれば、注ぎ方はその予定のとおりで変えず、選んでいなければ、前回の注ぎ方から変える。
 */
export function suggestNext(
  brews: readonly Brew[], beanId: number | null, conditions: BrewConditions, preset: Pick<Preset, 'waterWeight' | 'pours'> | null,
): Suggestion | null {
  // 同じ時刻の抽出が並んでいても、前回の抽出（latestBrew と同じく、一覧で先のもの）が最後に来る。
  const own = brewsOfBean(brews, beanId).reverse().sort((a, b) => a.startedAt - b.startedAt);
  const latest = own.at(-1);
  const taste = latest && tasteOf(latest, SELF_ID);
  if (!latest || !taste) return null;
  const history = own.filter((b) => b.tastes.length > 0).map((b) => ({ ...b, pours: knownPours(b.pours, b.waterWeight) }));
  const { waterWeight } = conditions;
  const pours = knownPours(preset ? planPours(preset.pours, preset.waterWeight, waterWeight) : latest.pours, waterWeight);
  // 未入力の数字は、始まりの値から動かすとみなす。
  const start = {
    beanWeight: conditions.beanWeight ?? dialStarts.beanWeight, waterWeight: waterWeight ?? dialStarts.waterWeight,
    grind: conditions.grind ?? dialStarts.grind, waterTemp: conditions.waterTemp ?? dialStarts.waterTemp, pours,
  };
  const predict = learn(history);
  // 前回から出発点までの差。比べられない項目は、前回と同じとみなす。
  const shift = recipeDifference(history[history.length - 1], { ...conditions, pours }).map((x) => x || 0);
  const miss = (recipe: FullRecipe) => {
    const [strength, bias] = predict(recipeDifference(start, recipe).map((x, i) => x + shift[i]));
    return strength ** 2 + bias ** 2;
  };

  const all = levers(start, preset === null);
  const isApplied = (lever: Lever) => 'pour' in lever || conditions[lever.field] !== null;
  // 反映できる変更に良いものがなければ、未入力の数字の変更を、手元で変えることとして示す。
  const best = choose(all.filter(isApplied), start, miss) ?? choose(all.filter((lever) => !isApplied(lever)), start, miss);
  const basis = `前回は${pastTaste(taste)}`;
  if (!best) return { kind: 'keep', conditions, change: { text: 'この条件を続けます', basis, applied: true, moves: [] } };
  const { lever, recipe } = best;
  if ('pour' in lever) {
    // 注ぎ方を変える案は、注ぎ方が分かるときだけ出る。
    const plan = recipe.pours!;
    const { field, index } = lever.pour;
    const pour = { field, index, up: plan[index][field] > start.pours![index][field] };
    return { kind: 'adjust', conditions, change: { text: describePour(pour, plan, spokenDial), pour, basis, applied: true, moves: [] }, plan };
  }
  const { field } = lever;
  const applied = isApplied(lever);
  const delta = exact(recipe[field] - start[field]);
  return {
    kind: 'adjust',
    conditions: applied ? { ...conditions, [field]: recipe[field] } : conditions,
    change: {
      text: `${describe(field, delta)}${applied ? 'ます' : 'てください'}`, basis, applied,
      moves: [{ field, direction: delta > 0 ? 'up' : 'down', amount: Math.abs(delta), applied }],
    },
    plan: field === 'waterWeight' && !preset ? recipe.pours ?? undefined : undefined,
  };
}
