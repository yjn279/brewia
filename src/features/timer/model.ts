import { SELF_ID, tasteOf } from '@/domain/people';
import type { Bean, Brew, BrewConditions, NewBrew, Person, Pour, Preset, Taste, TimerSession } from '@/domain/types';
import { brewsOfBean, defaultBeanId, defaultConditions, latestBrew, selectedPreset, withPreset } from '@/logic/defaults';
import { planPours } from '@/logic/plan';
import { advancePours, closePours, FIRST_POUR, nextPourStep } from '@/logic/pours';
import { suggestNext, type Suggestion } from '@/logic/suggest';
import { durationSeconds } from '@/logic/timer';
import { conditionFields, spokenDelta, type ConditionField, type Delta } from '@/components/conditions';
import { BASICS, type TipId } from '@/components/tips';

// 用意のもとになるデータ。選んでいるプリセットは、presets の中の 1 つ。
type TimerData = { beans: Bean[]; brews: Brew[]; presets: Preset[] };
export type TimerSnapshot = TimerData & { people: Person[]; session: TimerSession | null };
// bean は選んだ豆（豆なしは null）、conditions はいまの条件。appliedSuggestionKey は反映した提案、droppedSuggestionKey はプリセットを選んで済んだことにした提案。
export type ReadyState = TimerData & {
  status: 'ready'; bean: Bean | null; conditions: BrewConditions;
  defaultsKey: string; appliedSuggestionKey: string | null; droppedSuggestionKey: string | null;
};
// endedAt は「終了」を押した時刻で、saveFailed はその保存に失敗したこと。どちらも端末には残さない。
export type RunningState = { status: 'running'; bean: Bean | null; session: TimerSession; endedAt: number | null; saveFailed: boolean };
// 終了して抽出を保存したあと、抽出の確定で抽出の内容を直し、次の味わいの画面で味わいを書いている状態。brew は保存した抽出、session は「終了」を押す直前の計測。
// bean は brew の豆で、beans と brews は豆を選び直すための一覧。people は自分と一緒に飲む人。端末には残さず、開き直すと用意に戻る。
export type FinishedState = Pick<TimerData, 'beans' | 'brews'> & { status: 'finished'; bean: Bean | null; brew: Brew; people: Person[]; session: TimerSession };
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

// 条件が、選んだ豆の初期値から書き換わっているか。
const isEdited = ({ brews, presets, bean, conditions }: ReadyState) => JSON.stringify(conditions) !== JSON.stringify(defaultConditions(brews, beanIdOf(bean), selectedPreset(presets)));

// 豆を選んだ用意。previous は読み直す前の用意で、同じ豆なら、書き換えた条件を引き継ぐ。書き換えていなければ、もとになる抽出の値に合わせる。プリセットを直しても消しても、条件は変わらない。
export function prepareTimer({ beans, brews, presets }: TimerData, bean: Bean | null, previous?: ReadyState): ReadyState {
  const beanId = beanIdOf(bean);
  const source = latestBrew(brewsOfBean(brews, beanId)) ?? latestBrew(brews);
  const defaultsKey = JSON.stringify([source?.id, defaultConditions(brews, beanId)]);
  const same = previous && beanIdOf(previous.bean) === beanId ? previous : null;
  const kept = same && (same.defaultsKey === defaultsKey || isEdited(same)) ? same : null;
  return {
    status: 'ready', beans, brews, presets, bean, defaultsKey,
    conditions: kept?.conditions ?? defaultConditions(brews, beanId, selectedPreset(presets)),
    appliedSuggestionKey: kept?.appliedSuggestionKey ?? null,
    droppedSuggestionKey: kept?.droppedSuggestionKey ?? null,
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
  const preset = selectedPreset(presets);
  if (preset === null) return prepareTimer({ ...state, presets }, state.bean);
  return { ...state, presets, conditions: withPreset(state.conditions, preset), droppedSuggestionKey: latestSuggestion(state)?.key ?? null };
}

// 選んでいるプリセットの投目の予定を、いまの湯量に合わせたもの。選んでいないか、投目のないプリセットなら空。
export function plannedPours(state: ReadyState): Pour[] {
  const preset = selectedPreset(state.presets);
  return preset === null ? [] : planPours(preset.pours, preset.waterWeight, state.conditions.waterWeight);
}

// 計測をやめたあとの用意。豆と条件は、開始する前のまま（計測中の状態の値）にする。
export function abandonedTimer(data: TimerData, { bean, session }: RunningState): ReadyState {
  const { beanWeight, waterWeight, grind, waterTemp } = session;
  return { ...prepareTimer(data, bean), conditions: { beanWeight, waterWeight, grind, waterTemp } };
}

export function restoreTimer(snapshot: TimerSnapshot, previous: TimerState = { status: 'loading' }): TimerState {
  const { beans, brews, people, session } = snapshot;
  if (session) {
    const bean = findBean(beans, session.beanId);
    if (bean === undefined) throw new Error('計測中の豆が見つかりません。');
    const same = previous.status === 'running' && previous.session.startedAt === session.startedAt;
    return { status: 'running', bean, session, endedAt: same ? previous.endedAt : null, saveFailed: same && previous.saveFailed };
  }
  // 終了後の状態は、保存した抽出が残っていればその今の内容で保ち、消されていれば用意に戻す。
  if (previous.status === 'finished') {
    const saved = brews.find((brew) => brew.id === previous.brew.id);
    if (saved) {
      const bean = findBean(beans, saved.beanId);
      if (bean === undefined) throw new Error('抽出の豆が見つかりません。');
      return { ...previous, beans, brews, bean, brew: saved, people };
    }
  }
  // 選んでいた豆が消えていれば、初期値の豆を選び直す。
  const kept = previous.status === 'ready' ? findBean(beans, beanIdOf(previous.bean)) : undefined;
  const bean = kept !== undefined ? kept : findBean(beans, defaultBeanId(beans, brews));
  if (bean === undefined) throw new Error('選ぶ豆が見つかりません。');
  return prepareTimer(snapshot, bean, previous.status === 'ready' ? previous : undefined);
}

// 画面に出す提案。プリセットを選んで済んだことにした提案は出さない。
export function timerSuggestion(state: ReadyState) {
  const suggestion = latestSuggestion(state);
  return suggestion?.key === state.droppedSuggestionKey ? null : suggestion;
}

function latestSuggestion(state: ReadyState) {
  const suggestion = suggestNext(state.brews, beanIdOf(state.bean));
  const source = previousBrew(state);
  return suggestion === null ? null : { ...suggestion, key: JSON.stringify([beanIdOf(state.bean), source?.id, suggestion]) };
}

// 提案の動く項目を、条件の面に描く動きにする。
// 反映できる項目は、反映する前（applied が false）で、いまの値が提案の値と違うときだけ、いまの値から提案の値への向きと、提案の値を出す。未入力の項目は、比べるもとがないので出さない。
// 動かせない項目と手元で合わせる項目は、いまの値にも反映にもよらず出す。
export function suggestionDeltas(suggestion: Suggestion, conditions: BrewConditions, applied: boolean): Partial<Record<ConditionField, Delta>> {
  const deltas: Partial<Record<ConditionField, Delta>> = {};
  for (const move of suggestion.changes.flatMap((change) => change.moves)) {
    if (move.blocked || !move.applied) {
      deltas[move.field] = { direction: move.direction, amount: move.amount, look: move.blocked ? 'blocked' : 'manual' };
      continue;
    }
    const current = conditions[move.field];
    const target = suggestion.conditions[move.field];
    if (applied || current === null || target === null || current === target) continue;
    deltas[move.field] = { direction: current < target ? 'up' : 'down', amount: target, look: 'pending' };
  }
  return deltas;
}

// 提案の読み上げ。いま出している動きと同じ向きと値を、根拠と一緒に並べる。伝えることがなければ空。
export function spokenSuggestion(suggestion: Suggestion, deltas: Partial<Record<ConditionField, Delta>>): string {
  return suggestion.changes.flatMap(({ change, basis, applied, moves }) => {
    if (!applied || suggestion.kind === 'keep') return [`${change}、${basis}`];
    const shown = conditionFields.flatMap(({ field, name, unit }) => {
      const delta = moves.some((move) => move.field === field) ? deltas[field] : undefined;
      return delta === undefined ? [] : [`${name}を ${spokenDelta(delta, unit)}`];
    });
    return shown.length === 0 ? [] : [`${shown.join('、')}、${basis}`];
  }).join('。');
}

// 条件の 1 項目を、そのときの状態の条件に重ねて書き換える。読み込み中かどうかによらず、用意の状態でだけ受け止める。
export function editCondition(state: TimerState, field: ConditionField, value: number | null): TimerState {
  return state.status === 'ready' ? { ...state, conditions: { ...state.conditions, [field]: value } } : state;
}

// 提案を反映する。変わるのは、変わったあとの値を出している項目だけで、ほかの項目は手で書き換えた値のまま残す。反映は提案ごとに 1 回。
export function applySuggestion(state: ReadyState): ReadyState {
  const suggestion = timerSuggestion(state);
  if (!suggestion) return state;
  const pending = Object.entries(suggestionDeltas(suggestion, state.conditions, suggestion.key === state.appliedSuggestionKey)).filter(([, delta]) => delta.look === 'pending');
  if (pending.length === 0) return state;
  return { ...state, conditions: { ...state.conditions, ...Object.fromEntries(pending.map(([field, { amount }]) => [field, amount])) }, appliedSuggestionKey: suggestion.key };
}

// 投目のボタンを次に押すことを示す吹き出し。
export const pourTip = (pours: readonly Pour[]): TipId => (nextPourStep(pours).phase === 'end' ? 'pourEnd' : 'pourStart');

// いまの状態に当てはまる吹き出し。どれを先に出すかは、吹き出しの優先の順で決まる。
// 用意では、反映できる提案があればその反映、なければ数字を決めること。開始は、いつも当てはまる。豆とプリセットは、一杯目を記録したあとで、まだ使っていないとき。計測中は投目のボタンで、注いでいない間は終了も。終了したあとは確定。
export function timerTips(state: TimerState): readonly TipId[] {
  if (state.status === 'ready') {
    const tips: TipId[] = [applySuggestion(state) === state ? 'number' : 'apply', 'start'];
    if (state.brews.length === 0) return tips;
    if (state.beans.length === 0) tips.push('bean');
    if (state.presets.length > 0 && !selectedPreset(state.presets)) tips.push('preset');
    return tips;
  }
  if (state.status === 'finished') return ['review'];
  if (state.status !== 'running' || state.endedAt !== null) return [];
  const tip = pourTip(state.session.pours);
  return tip === 'pourStart' ? [tip, 'finish'] : [tip];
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
    preset: preset && { name: preset.name, pours: plannedPours(state) },
  };
}

// 計測中の投目の予定。プリセットを選ばずに始めたか、投目のないプリセットなら空。
export const sessionPlan = (session: TimerSession): Pour[] => session.preset?.pours ?? [];

// 計測中に見せる投目の行（1 投目が 1）。target はいま目安にする行で、注いでいる投目か、注いでいなければ次の予定。next は、入れば一緒に見せる、その次の予定。total は並ぶ行の数。
// 予定がないか、予定より多く注いでいれば、target も next もいちばん新しい投目。
export function watchedPours(session: TimerSession): { target: number; next: number; total: number } {
  const { pours } = session;
  const total = Math.max(pours.length, sessionPlan(session).length);
  const next = Math.min(pours.length + 1, total);
  return { target: nextPourStep(pours).phase === 'end' ? pours.length : next, next, total };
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
