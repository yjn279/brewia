import { SELF_ID, tasteOf } from '@/domain/people';
import type { Bean, Brew, BrewConditions, Gear, NewBrew, Person, Pour, Preset, Taste, TimerSession } from '@/domain/types';
import { ALL_GEAR, brewsOfBean, defaultBeanId, defaultConditions, isUsable, latestBrew, onlyUsable, presetConditions, previousTaste, selectedPreset, withPreset } from '@/logic/defaults';
import { dialSpecs, dialText, spokenDial } from '@/logic/dial';
import { adjustPours, planPours, pourCurve, spokenPlan } from '@/logic/plan';
import { advancePours, closePours, FIRST_POUR, nextPourStep } from '@/logic/pours';
import { describePour, suggestNext, type PourChange, type Suggestion } from '@/logic/suggest';
import { durationSeconds } from '@/logic/timer';
import { conditionFields, spokenDelta, type ConditionField, type Delta } from '@/components/conditions';
import { BASICS, type TipId } from '@/components/tips';

// 用意のもとになるデータ。選んでいるプリセットは、presets の中の 1 つ。gear は持っている道具。
type TimerData = { beans: Bean[]; brews: Brew[]; presets: Preset[]; gear: Gear };
export type TimerSnapshot = TimerData & { people: Person[]; session: TimerSession | null };
// 提案は用意の時に計算し、数字を手で変えても選び直さない。反映かプリセットの選択で済みになる。
export type ReadyState = TimerData & {
  status: 'ready'; bean: Bean | null; conditions: BrewConditions;
  defaultsKey: string; suggestion: Suggestion | null; dismissed: boolean; suggestedPours?: Pour[];
};
// presets は、選ばずに始めた計測でも、プリセットの面の場所を保つために持つ。endedAt は「終了」を押した時刻で、saveFailed はその保存に失敗したこと。どれも端末には残さない。
export type RunningState = Pick<TimerData, 'presets'> & { status: 'running'; bean: Bean | null; session: TimerSession; endedAt: number | null; saveFailed: boolean };
// 終了して抽出を保存したあと、抽出の確定で抽出の内容を直し、次の味わいの画面で味わいを書いている状態。brew は保存した抽出、session は「終了」を押す直前の計測。
// bean は brew の豆で、beans と brews は豆を選び直すための一覧、presets はプリセットに登録するときに名前が重ならないかを見る一覧。people は自分とゲスト。端末には残さず、開き直すと用意に戻る。
export type FinishedState = Pick<TimerData, 'beans' | 'brews' | 'presets'> & { status: 'finished'; bean: Bean | null; brew: Brew; people: Person[]; session: TimerSession };
export type TimerState = { status: 'loading' } | ReadyState | RunningState | FinishedState;

const beanIdOf = (bean: Bean | null) => bean?.id ?? null;

// 番号の豆。豆なし（null）は null、一覧になければ undefined。
export function findBean(beans: Bean[], id: number | null): Bean | null | undefined {
  return id === null ? null : beans.find((candidate) => candidate.id === id);
}

// 選んだ豆（豆なしを含む）の直近の抽出。前回の味わいと提案のもとになる。
export function previousBrew(state: ReadyState): Brew | undefined {
  return latestBrew(brewsOfBean(state.brews, beanIdOf(state.bean)));
}

// 味わいの「確定」のあと、次の一杯の用意へ飛ばす丸の味わい。飛ばすのは、自分の味わいがあり、いまの用意がその一杯を前回とするときだけ。
export function flightTaste(state: TimerState, { brew }: FinishedState): Taste | null {
  const previous = state.status === 'ready' ? previousBrew(state) : undefined;
  return previous?.id === brew.id ? tasteOf(previous, SELF_ID) : null;
}

// 反映済みの予定は、もとにしたプリセットの配分・時刻や前回の実績が変わったら外す。
const planKey = (preset: Preset | null, source?: Brew) =>
  JSON.stringify([preset?.id, preset?.waterWeight, preset?.pours ?? source?.pours]);

// 丸めで不完全な予定が総湯量に届いても、注湯の提案には使わない。前回の実績を使うのは未選択のときだけ。
function suggestionPours(preset: Preset | null, source?: Brew) {
  if (!preset || !source) return undefined;
  if (!pourCurve(preset.pours, preset.waterWeight)) return [];
  return planPours(preset.pours, preset.waterWeight, source.waterWeight);
}

// 選んだ豆の、道具が gear のときの条件の初期値。
const initialConditions = ({ brews, presets, bean }: ReadyState, gear: Gear) => defaultConditions(brews, beanIdOf(bean), presetConditions(presets, gear));
// 条件が、初期値から書き換わっているか。
const isEdited = (state: ReadyState) => JSON.stringify(state.conditions) !== JSON.stringify(initialConditions(state, state.gear));

// 持っている道具を替えた用意。初期値のままの項目だけを、替えたあとの道具での初期値にする。
function changeGear(state: ReadyState, gear: Gear): ReadyState {
  const [before, after] = [initialConditions(state, state.gear), initialConditions(state, gear)];
  const { grind, waterTemp } = state.conditions;
  return { ...state, gear, conditions: { ...state.conditions, grind: grind === before.grind ? after.grind : grind, waterTemp: waterTemp === before.waterTemp ? after.waterTemp : waterTemp } };
}

// 次の一杯の提案。持っていない道具の値は、未入力とみなして動かさず、手で変えるように勧める案も出さない。
function suggest(brews: readonly Brew[], beanId: number | null, gear: Gear, pours?: readonly Pour[]): Suggestion | null {
  const suggestion = suggestNext(brews.map((brew) => onlyUsable(brew, gear)), beanId, pours);
  return suggestion?.changes.every(({ moves }) => moves.every(({ field }) => isUsable(field, gear))) ? suggestion : null;
}

// 豆を選んだ用意。previous は読み直す前の用意で、同じ豆なら、書き換えた条件を引き継ぐ（道具が替わっていれば、初期値のままの項目は作り直す）。書き換えていなければ、もとになる抽出か、新しく選ばれたプリセットの値に合わせる。プリセットを直しても消しても、条件は変わらない。
// 済んだ提案は、もとになる抽出の条件と自分の味わいが同じあいだだけ済んだままにし、反映した予定は、さらに予定のもとが同じあいだだけ残す。
export function prepareTimer({ beans, brews, presets, gear }: TimerData, bean: Bean | null, previous?: ReadyState): ReadyState {
  const beanId = beanIdOf(bean);
  const source = latestBrew(brewsOfBean(brews, beanId)) ?? latestBrew(brews);
  const defaultsKey = JSON.stringify([source?.id, defaultConditions(brews, beanId)]);
  const same = previous && beanIdOf(previous.bean) === beanId ? changeGear(previous, gear) : null;
  const unchanged = same?.defaultsKey === defaultsKey;
  const preset = selectedPreset(presets);
  const chosen = preset !== null && same !== null && selectedPreset(same.presets)?.id !== preset.id;
  const kept = same && ((unchanged && !chosen) || isEdited(same)) ? same : null;
  const dismissed = unchanged && same.dismissed && JSON.stringify(previousTaste(same.brews, beanId)) === JSON.stringify(previousTaste(brews, beanId));
  const keepPlan = dismissed && planKey(preset, source) === planKey(selectedPreset(same.presets), previousBrew(same));
  return {
    status: 'ready', beans, brews, presets, gear, bean, defaultsKey,
    conditions: kept?.conditions ?? defaultConditions(brews, beanId, presetConditions(presets, gear)),
    suggestion: dismissed ? null : suggest(brews, beanId, gear, suggestionPours(preset, source)), dismissed,
    suggestedPours: keepPlan ? same.suggestedPours : undefined,
  };
}

// 選ぶ面で豆を選ぶ。beans は、選ぶ面で登録した豆も含む一覧。用意では、同じ豆なら何も変えない。抽出の確定では一覧だけを替え、選んだ豆は下書きが持つ。
export function chooseBean(state: TimerState, bean: Bean | null, beans: Bean[]): TimerState {
  if (state.status === 'finished') return { ...state, beans };
  return state.status !== 'ready' || beanIdOf(state.bean) === beanIdOf(bean) ? state : prepareTimer({ ...state, beans }, bean);
}

// 選ぶプリセットを替える（id が null なら外す）。選ぶと、条件をプリセットの値にし、出ていた提案を済んだことにする。同じプリセットを選び直しても、条件をプリセットの値に戻す。
// 外すと、条件は選んだ豆の前回の抽出に戻る。もともと選んでいなければ、何も変えない。
export function choosePreset(state: TimerState, id: number | null): TimerState {
  if (state.status !== 'ready' || (id === null && selectedPreset(state.presets) === null)) return state;
  const presets = state.presets.map((preset) => ({ ...preset, selected: preset.id === id }));
  const preset = presetConditions(presets, state.gear);
  if (preset === null) return prepareTimer({ ...state, presets }, state.bean);
  return { ...state, presets, conditions: withPreset(state.conditions, preset), suggestion: null, dismissed: true, suggestedPours: undefined };
}

// 反映した予定は毎回もとの配分から計算する。総量が未入力か、丸めると投目が消えるときは使わない。
function scaledPlan(pours: Pour[], grams: number | null): Pour[] {
  const curve = pourCurve(pours, pours.at(-1)?.water ?? null);
  if (!curve || !grams) return [];
  return grams === curve.grams ? pours : adjustPours(curve, curve.seconds, grams, 0) ?? [];
}

export function plannedPours(state: ReadyState): Pour[] {
  const { waterWeight } = state.conditions;
  if (state.suggestedPours) return scaledPlan(state.suggestedPours, waterWeight);
  const preset = selectedPreset(state.presets);
  return preset ? planPours(preset.pours, preset.waterWeight, waterWeight) : [];
}

// 計測をやめたあとの用意。豆と条件は、開始する前のまま（計測中の状態の値）にする。
export function abandonedTimer(data: TimerData, { bean, session }: RunningState): ReadyState {
  const { beanWeight, waterWeight, grind, waterTemp } = session;
  const ready = { ...prepareTimer(data, bean), conditions: { beanWeight, waterWeight, grind, waterTemp } };
  return session.suggestedPours ? { ...ready, suggestedPours: session.suggestedPours, suggestion: null, dismissed: true } : ready;
}

export function restoreTimer(snapshot: TimerSnapshot, previous: TimerState = { status: 'loading' }): TimerState {
  const { beans, brews, people, presets, session } = snapshot;
  if (session) {
    const bean = findBean(beans, session.beanId);
    if (bean === undefined) throw new Error('計測中の豆が見つかりません。');
    const same = previous.status === 'running' && previous.session.startedAt === session.startedAt;
    return { status: 'running', presets, bean, session, endedAt: same ? previous.endedAt : null, saveFailed: same && previous.saveFailed };
  }
  // 終了後の状態は、保存した抽出が残っていればその今の内容で保ち、消されていれば用意に戻す。
  if (previous.status === 'finished') {
    const saved = brews.find((brew) => brew.id === previous.brew.id);
    if (saved) {
      const bean = findBean(beans, saved.beanId);
      if (bean === undefined) throw new Error('抽出の豆が見つかりません。');
      return { ...previous, beans, brews, presets, bean, brew: saved, people };
    }
  }
  // 選んでいた豆が消えていれば、初期値の豆を選び直す。豆が 1 つもなく、選びようがなかった「豆なし」も、条件を書き換えていなければ選び直す（初めて豆が届いたなど）。
  const chosen = previous.status === 'ready' && (previous.beans.length > 0 || isEdited(previous));
  const kept = chosen ? findBean(beans, beanIdOf(previous.bean)) : undefined;
  const bean = kept !== undefined ? kept : findBean(beans, defaultBeanId(beans, brews));
  if (bean === undefined) throw new Error('選ぶ豆が見つかりません。');
  return prepareTimer(snapshot, bean, previous.status === 'ready' ? previous : undefined);
}

// 注ぎ方の変更の見せ方。name は変わるもの、amount は反映したあとの値。配分の変更で減るか増える側の投目は、総量が同じなので書かず、読み上げでだけ伝える。
export type PourMove = { name: string; direction: Delta['direction']; amount: string };

const pourMove = (pour: PourChange, plan: readonly Pour[]): PourMove => ({
  direction: pour.more ? 'up' : 'down',
  ...('end' in pour ? { name: '注ぎ終わり', amount: dialText(dialSpecs.pourTime, pour.end) } : { name: '1 投目', amount: `${plan[0].water} g` }),
});

// 数字の矢印と注ぎ方の変更、読み上げ、反映先を同じ内容から作る。
export function timerSuggestion(state: ReadyState) {
  const suggestion = state.suggestion;
  if (!suggestion) return null;
  const deltas: Partial<Record<ConditionField, Delta>> = {};
  const pending: Partial<BrewConditions> = {};
  for (const move of suggestion.changes.flatMap((change) => change.moves)) {
    const { field } = move;
    if (!move.applied) {
      deltas[field] = { direction: move.direction, amount: move.amount, look: 'manual' };
      continue;
    }
    const current = state.conditions[field];
    const target = suggestion.conditions[field];
    if (current === null || target === null || current === target) continue;
    pending[field] = target;
    deltas[field] = { direction: current < target ? 'up' : 'down', amount: target, look: 'pending' };
  }
  const conditions = { ...state.conditions, ...pending };
  if ((pending.beanWeight || pending.waterWeight) && conditions.beanWeight !== null && conditions.waterWeight !== null && conditions.beanWeight >= conditions.waterWeight) return null;
  const plan = suggestion.plan ? scaledPlan(suggestion.plan, conditions.waterWeight) : [];
  // 予定を合わせられないときに、同時調整の一部だけを反映しない。
  if (suggestion.plan && !plan.length) return null;
  const pours = plan.length ? suggestion.changes.flatMap(({ pour }) => pour ?? []) : [];
  const shown = conditionFields.flatMap(({ field, name, unit }) => {
    const delta = deltas[field];
    return delta?.look === 'pending' ? [`${name}を ${spokenDelta(delta, unit)}`] : [];
  });
  const first = suggestion.changes[0];
  if (suggestion.kind === 'keep' || !first.applied) shown.push(first.change);
  shown.push(...pours.map((pour) => describePour(pour, plan, spokenDial)));
  const spoken = shown.length ? `${shown.join('、')}、${first.basis}` : '';
  const applicable = Object.keys(pending).length > 0 || pours.length > 0;
  return { ...suggestion, conditions, deltas, spoken, pourMoves: pours.map((pour) => pourMove(pour, plan)), applicable, plan: pours.length > 0 || pending.waterWeight ? suggestion.plan : undefined };
}

// 条件の 1 項目を、そのときの状態の条件に重ねて書き換える。読み込み中かどうかによらず、用意の状態でだけ受け止める。
export function editCondition(state: TimerState, field: ConditionField, value: number | null): TimerState {
  return state.status === 'ready' ? { ...state, conditions: { ...state.conditions, [field]: value } } : state;
}

// 予告している数字と予定だけを一度に反映する。
export function applySuggestion(state: ReadyState): ReadyState {
  const suggestion = timerSuggestion(state);
  if (!suggestion?.applicable) return state;
  return { ...state, conditions: suggestion.conditions, suggestedPours: suggestion.plan, suggestion: null, dismissed: true };
}

// 投目のボタンを次に押すことを示す吹き出し。
export const pourTip = (pours: readonly Pour[]): TipId => (nextPourStep(pours).phase === 'end' ? 'pourEnd' : 'pourStart');

// いまの状態に当てはまる吹き出し。どれを先に出すかは、吹き出しの優先の順で決まる。
// 用意では、反映できる提案があればその反映、なければ、プリセットを選んでいないときに数字を決めること。開始は、いつも当てはまる。一杯目を記録するまでは、選んでいるプリセットに沿うことと、自分の淹れ方でもよいこと。プリセットは、一杯目を記録したあとで、選んでいないとき。計測中は投目のボタンで、注いでいない間は終了も。終了したあとは確定。
export function timerTips(state: TimerState): readonly TipId[] {
  if (state.status === 'ready') {
    const tips: TipId[] = ['start'];
    const preset = selectedPreset(state.presets);
    if (timerSuggestion(state)?.applicable) tips.push('apply');
    else if (!preset) tips.push('number');
    if (state.brews.length === 0) return preset ? [...tips, 'follow', 'ownWay'] : tips;
    if (state.presets.length > 0 && !preset) tips.push('preset');
    return tips;
  }
  if (state.status === 'finished') return ['review'];
  if (state.status !== 'running' || state.endedAt !== null) return [];
  const tip = pourTip(state.session.pours);
  return tip === 'pourStart' ? [tip, 'finish'] : [tip];
}

// 味わいの画面の吹き出し。saved は保存してある抽出。使った豆は、豆なしの一杯で、豆を 1 つも登録していないとき。プリセットに残すことは、プリセットを選ばずに淹れたとき。
export const tasteTips = ({ beans, session }: FinishedState, saved: Brew): readonly TipId[] =>
  [...(saved.beanId === null && beans.length === 0 ? ['bean'] as const : []), ...(session.preset === null ? ['savePreset'] as const : [])];

// 持っている道具の答え。saved は端末に残っている答え。答えていなければ、豆か記録か計測があれば両方を持っているとみなし、どれもなければ null（最初のページで聞く）。
// 豆も記録もない用意に、同期で初めて記録が届いたら、値のある項目の道具をオンにする。値を記録していた人は、その道具を持っているため。オフにはしない。
export function answeredGear(saved: Gear | null, { beans, brews, session }: Pick<TimerSnapshot, 'beans' | 'brews' | 'session'>, previous: TimerState): Gear | null {
  if (saved === null) return beans.length > 0 || brews.length > 0 || session ? ALL_GEAR : null;
  if (previous.status !== 'ready' || previous.beans.length > 0 || previous.brews.length > 0) return saved;
  const grinder = saved.grinder || brews.some(({ grind }) => grind !== null);
  const thermometer = saved.thermometer || brews.some(({ waterTemp }) => waterTemp !== null);
  return grinder === saved.grinder && thermometer === saved.thermometer ? saved : { grinder, thermometer };
}

// 吹き出しの印がまだない人が、もう知っているはずの操作。豆も記録もない人は、何も知らない。ほかの人は、最初の一杯までのことと、使ったことのある機能を知っている。
export function knownTips({ beans, brews, people, presets }: TimerSnapshot): readonly TipId[] {
  if (beans.length === 0 && brews.length === 0) return [];
  return [...BASICS, ...(people.length > 1 ? ['people', 'invite'] as const : []), ...(presets.length > 0 ? ['savePreset', 'preset'] as const : [])];
}

// 開始。1 投目の注ぎ始めを兼ねる。投目の予定は計測の中に写し、計測の途中では変えない。
export function startSession(state: ReadyState, now: number): TimerSession {
  const preset = selectedPreset(state.presets);
  return {
    ...state.conditions, beanId: beanIdOf(state.bean), startedAt: now, pours: [FIRST_POUR],
    preset: preset && { name: preset.name, country: preset.country, pours: planPours(preset.pours, preset.waterWeight, state.conditions.waterWeight) },
    suggestedPours: state.suggestedPours && plannedPours(state),
  };
}

// 計測中の投目の予定。反映した予定を、プリセットの予定より優先する。注ぎ終えた投目には、この予定の累計湯量が入る。
export const sessionPlan = (session: TimerSession): Pour[] => session.suggestedPours ?? session.preset?.pours ?? [];

// いま目安にする投目の予定。注いでいる投目の注ぎ終わり（phase が end）か、次の投目の注ぎ始めの時刻と、そこまでの累計湯量。用意（pours が null）では、1 投目を注いでいるものとして求める。
// 予定がないか、予定より多く注いでいれば null。欠けた値は null のまま返す。
export function pourTarget(pours: readonly Pour[] | null, plan: readonly Pour[]) {
  const poured = pours ?? [FIRST_POUR];
  const { number, phase } = nextPourStep(poured);
  const spoken = spokenPlan(poured, plan);
  return spoken === undefined ? null : { phase, time: plan[number - 1][phase], water: plan[number - 1].water, spoken };
}

// 投目のボタン。注いでいる投目の注ぎ終わりか、次の投目の注ぎ始めを記録する。
export function advanceSession(session: TimerSession, now: number): TimerSession {
  return { ...session, pours: advancePours(session.pours, session.startedAt, now, sessionPlan(session)) };
}

// 終了。注いでいる投目の注ぎ終わりは終了の時刻にする。
export function completedBrew(session: TimerSession, endedAt: number): NewBrew {
  return {
    beanId: session.beanId, startedAt: session.startedAt,
    beanWeight: session.beanWeight, waterWeight: session.waterWeight, grind: session.grind, waterTemp: session.waterTemp,
    pours: closePours(session.pours, session.startedAt, endedAt, sessionPlan(session)),
    durationSec: durationSeconds(session.startedAt, endedAt), notes: '',
  };
}

// 計測が保存済みかを開始時刻で見分ける。豆は保存のあとに消されて豆なしになりうるため、照合に使わない。
export function savedSessionBrew(brews: readonly Brew[], session: TimerSession): Brew | undefined {
  return brews.find((brew) => brew.startedAt === session.startedAt);
}
