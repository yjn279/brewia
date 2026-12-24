import { SELF_ID, tasteOf } from '@/domain/people';
import type { Bean, Brew, BrewConditions, NewBrew, Person, Pour, Taste, TimerSession } from '@/domain/types';
import { brewsOfBean, defaultBeanId, defaultConditions, latestBrew } from '@/logic/defaults';
import { advancePours, closePours, nextPourStep } from '@/logic/pours';
import { suggestNext, type Suggestion } from '@/logic/suggest';
import { durationSeconds } from '@/logic/timer';
import { conditionFields, spokenDelta, type ConditionField, type Delta } from '@/components/conditions';
import type { TipId } from '@/components/tips';

export type TimerSnapshot = { beans: Bean[]; brews: Brew[]; people: Person[]; session: TimerSession | null };
// bean は選んだ豆（豆なしは null）、conditions はいまの条件。
export type ReadyState = {
  status: 'ready'; beans: Bean[]; brews: Brew[]; bean: Bean | null; conditions: BrewConditions;
  defaultsKey: string; appliedSuggestionKey: string | null;
};
// endedAt は「終了」を押した時刻で、saveFailed はその保存に失敗したこと。どちらも端末には残さない。
export type RunningState = { status: 'running'; bean: Bean | null; session: TimerSession; endedAt: number | null; saveFailed: boolean };
// 終了して抽出を保存したあと、抽出の確定で抽出の内容を直し、次の味わいの画面で味わいを書いている状態。brew は保存した抽出、session は「終了」を押す直前の計測。
// people は自分と一緒に飲む人。端末には残さず、開き直すと用意に戻る。
export type FinishedState = { status: 'finished'; bean: Bean | null; brew: Brew; people: Person[]; session: TimerSession };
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

export function prepareTimer(beans: Bean[], brews: Brew[], bean: Bean | null, previous?: ReadyState): ReadyState {
  const beanId = beanIdOf(bean);
  const defaults = defaultConditions(brews, beanId);
  const source = latestBrew(brewsOfBean(brews, beanId)) ?? latestBrew(brews);
  const defaultsKey = JSON.stringify([source?.id, defaults]);
  const preserve = previous !== undefined && beanIdOf(previous.bean) === beanId && previous.defaultsKey === defaultsKey;
  return {
    status: 'ready', beans, brews, bean, defaultsKey,
    conditions: preserve ? previous.conditions : defaults,
    appliedSuggestionKey: preserve ? previous.appliedSuggestionKey : null,
  };
}

// 選ぶ面で豆を選ぶ。beans は、選ぶ面で登録した豆も含む一覧。同じ豆なら何も変えない。
export function chooseBean(state: TimerState, bean: Bean | null, beans: Bean[]): TimerState {
  return state.status !== 'ready' || beanIdOf(state.bean) === beanIdOf(bean) ? state : prepareTimer(beans, state.brews, bean);
}

// 計測をやめたあとの用意。豆と条件は、開始する前のまま（計測中の状態の値）にする。
export function abandonedTimer(beans: Bean[], brews: Brew[], { bean, session }: RunningState): ReadyState {
  const { beanWeight, waterWeight, grind, waterTemp } = session;
  return { ...prepareTimer(beans, brews, bean), conditions: { beanWeight, waterWeight, grind, waterTemp } };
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
      return { ...previous, bean, brew: saved, people };
    }
  }
  // 選んでいた豆が消えていれば、初期値の豆を選び直す。
  const kept = previous.status === 'ready' ? findBean(beans, beanIdOf(previous.bean)) : undefined;
  const bean = kept !== undefined ? kept : findBean(beans, defaultBeanId(beans, brews));
  if (bean === undefined) throw new Error('選ぶ豆が見つかりません。');
  return prepareTimer(beans, brews, bean, previous.status === 'ready' ? previous : undefined);
}

export function timerSuggestion(state: ReadyState) {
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

// いまの状態で、次の操作を示す吹き出し。用意では、反映できる提案があればその反映、なければ数字を決めること。計測中は、投目のボタン。
export function timerTip(state: TimerState): TipId | null {
  if (state.status === 'ready') return applySuggestion(state) === state ? 'number' : 'apply';
  return state.status === 'running' && state.endedAt === null ? pourTip(state.session.pours) : null;
}

// 投目のボタン。注いでいる投目の注ぎ終わりか、次の投目の注ぎ始めを記録する。
export function advanceSession(session: TimerSession, now: number): TimerSession {
  return { ...session, pours: advancePours(session.pours, session.startedAt, now) };
}

// 終了。注いでいる投目の注ぎ終わりは終了の時刻にする。
export function completedBrew(session: TimerSession, endedAt: number): NewBrew {
  return {
    beanId: session.beanId, startedAt: session.startedAt,
    beanWeight: session.beanWeight, waterWeight: session.waterWeight, grind: session.grind, waterTemp: session.waterTemp,
    pours: closePours(session.pours, session.startedAt, endedAt),
    durationSec: durationSeconds(session.startedAt, endedAt), notes: '',
  };
}

// 計測が保存済みかを開始時刻で見分ける。豆は保存のあとに消されて豆なしになりうるため、照合に使わない。
export function savedSessionBrew(brews: readonly Brew[], session: TimerSession): Brew | undefined {
  return brews.find((brew) => brew.startedAt === session.startedAt);
}
