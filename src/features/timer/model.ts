import type { Bean, Brew, NewBrew, TimerSession } from '@/domain/types';
import { brewsOfBean, defaultBeanId, defaultConditions, latestBrew } from '@/logic/defaults';
import { advancePours, closePours } from '@/logic/pours';
import { suggestNext, type Suggestion } from '@/logic/suggest';
import { durationSeconds } from '@/logic/timer';
import { conditionValue, conditionsForm, type ConditionField, type ConditionsForm } from '@/components/conditions';
import type { Delta } from '@/components/ConditionFacts';

export type TimerSnapshot = { beans: Bean[]; brews: Brew[]; session: TimerSession | null };
// bean は選んだ豆。豆なしは null。
export type ReadyState = {
  status: 'ready'; beans: Bean[]; brews: Brew[]; bean: Bean | null; form: ConditionsForm;
  defaultsKey: string; appliedSuggestionKey: string | null;
};
export type RunningState = { status: 'running'; bean: Bean | null; session: TimerSession; endedAt: number | null };
// 終了して抽出を保存したあと、抽出の確定で抽出の内容を直し、次の味の評価のページで味わいを書いている状態。brew は保存した抽出。
// guestNames は過去に使ったゲストの名前、selfName は自分の名前。端末には残さず、開き直すと用意に戻る。
export type FinishedState = {
  status: 'finished'; bean: Bean | null; brew: Brew; guestNames: string[]; selfName: string | null;
};
export type TimerState = { status: 'loading' } | ReadyState | RunningState | FinishedState;

const beanIdOf = (bean: Bean | null) => bean?.id ?? null;

// 選んだ豆（豆なしを含む）の直近の抽出。前回の味わいと提案のもとになる。
export function previousBrew(state: ReadyState): Brew | undefined {
  return latestBrew(brewsOfBean(state.brews, beanIdOf(state.bean)));
}

export function prepareTimer(beans: Bean[], brews: Brew[], bean: Bean | null, previous?: ReadyState): ReadyState {
  const beanId = beanIdOf(bean);
  const defaults = defaultConditions(brews, beanId);
  const source = latestBrew(brewsOfBean(brews, beanId)) ?? latestBrew(brews);
  const defaultsKey = JSON.stringify([source?.id, defaults]);
  const preserve = previous !== undefined && beanIdOf(previous.bean) === beanId && previous.defaultsKey === defaultsKey;
  return {
    status: 'ready', beans, brews, bean, defaultsKey,
    form: preserve ? previous.form : conditionsForm(defaults),
    appliedSuggestionKey: preserve ? previous.appliedSuggestionKey : null,
  };
}

function findBean(beans: Bean[], id: number | null): Bean | null | undefined {
  return id === null ? null : beans.find((candidate) => candidate.id === id);
}

export function restoreTimer(snapshot: TimerSnapshot, previous: TimerState = { status: 'loading' }): TimerState {
  const { beans, brews, session } = snapshot;
  if (session) {
    const bean = findBean(beans, session.beanId);
    if (bean === undefined) throw new Error('計測中の豆が見つかりません。');
    return {
      status: 'running', bean, session,
      endedAt: previous.status === 'running' && previous.session.startedAt === session.startedAt ? previous.endedAt : null,
    };
  }
  // 終了後の状態は、保存した抽出が残っていればその今の内容で保ち、消されていれば用意に戻す。
  if (previous.status === 'finished') {
    const saved = brews.find((brew) => brew.id === previous.brew.id);
    if (saved) {
      const bean = findBean(beans, saved.beanId);
      if (bean === undefined) throw new Error('抽出の豆が見つかりません。');
      return { ...previous, bean, brew: saved };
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

// 提案の動く項目を、条件の数字の下に描く動きにする。動く項目がない提案は undefined で、動きの行を持たない。
// 動かせない項目と手元で合わせる項目は、欄の値によらず出す。手元で合わせる項目は変える量を添える。
// 反映できる項目は、反映した後（applied）なら反映済みにする。反映する前は、いまの欄の値から反映したあとの値への向きと、その値を添える。
// 欄の値が提案と同じ項目は変わらないので、欄が空か誤りのある項目は比べるもとがないので、出さない。
export function suggestionDeltas(suggestion: Suggestion, form: ConditionsForm, applied: boolean): Partial<Record<ConditionField, Delta>> | undefined {
  const moves = suggestion.changes.flatMap((change) => change.moves);
  if (moves.length === 0) return undefined;
  const deltas: Partial<Record<ConditionField, Delta>> = {};
  const after = conditionsForm(suggestion.conditions);
  for (const move of moves) {
    if (move.blocked) deltas[move.field] = { direction: move.direction, value: null, look: 'blocked' };
    else if (!move.applied) deltas[move.field] = { direction: move.direction, value: move.amount === null ? null : String(move.amount), look: 'manual' };
    else if (applied) deltas[move.field] = { direction: move.direction, value: after[move.field], look: 'applied' };
    else {
      const current = conditionValue(form, move.field);
      const target = suggestion.conditions[move.field];
      if (current !== null && target !== null && current !== target) {
        deltas[move.field] = { direction: current < target ? 'up' : 'down', value: after[move.field], look: 'pending' };
      }
    }
  }
  return deltas;
}

// 「反映」のボタンを出すか。反映する前で、反映できる項目のどれかが欄で提案の値と違う（空や誤りを含む）ときだけ出す。
// 押しても欄が変わらないときは出さない。
export function suggestionApplicable(suggestion: Suggestion, form: ConditionsForm, applied: boolean): boolean {
  return !applied && suggestion.kind !== 'keep' && suggestion.changes.flatMap((change) => change.moves)
    .some((move) => move.applied && !move.blocked && conditionValue(form, move.field) !== suggestion.conditions[move.field]);
}

// 提案の読み上げ。変更点ごとに「変える内容、根拠」を並べ、反映後は「反映済み」を足す。
export function spokenSuggestion(suggestion: Suggestion, applied: boolean): string {
  const lines = suggestion.changes.map(({ change, basis }) => `${change}、${basis}`);
  return [...lines, ...(applied ? ['反映済み'] : [])].join('。');
}

// 条件の 1 項目を、そのときの状態の条件に重ねて書き換える。読み込み中かどうかによらず、用意の状態でだけ受け止める。
export function editCondition(state: TimerState, field: ConditionField, value: string): TimerState {
  return state.status === 'ready' ? { ...state, form: { ...state.form, [field]: value } } : state;
}

export function applySuggestion(state: ReadyState): ReadyState {
  const suggestion = timerSuggestion(state);
  if (!suggestion || suggestion.kind === 'keep' || suggestion.key === state.appliedSuggestionKey) return state;
  return { ...state, form: conditionsForm(suggestion.conditions), appliedSuggestionKey: suggestion.key };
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
