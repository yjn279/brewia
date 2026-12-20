import type { Bean, Brew, NewBrew, TimerSession } from '@/domain/types';
import { defaultConditions, latestBrew } from '@/logic/defaults';
import { suggestNext, type Suggestion } from '@/logic/suggest';
import { durationSeconds, nextLap } from '@/logic/timer';
import { conditionsForm, type ConditionField, type ConditionsForm } from '@/components/conditions';
import type { Delta } from '@/components/ConditionFacts';

export type TimerSnapshot = { beans: Bean[]; brews: Brew[]; session: TimerSession | null };
export type ReadyState = {
  status: 'ready'; beans: Bean[]; brews: Brew[]; bean: Bean; form: ConditionsForm;
  defaultsKey: string; appliedSuggestionKey: string | null;
};
export type RunningState = { status: 'running'; bean: Bean; session: TimerSession; endedAt: number | null };
export type TimerState = { status: 'loading' } | { status: 'empty' } | ReadyState | RunningState;

export function prepareTimer(beans: Bean[], brews: Brew[], bean: Bean, previous?: ReadyState): ReadyState {
  const defaults = defaultConditions(brews, bean.id);
  const source = latestBrew(brews.filter((brew) => brew.beanId === bean.id)) ?? latestBrew(brews);
  const defaultsKey = JSON.stringify([source?.id, defaults]);
  const preserve = previous?.bean.id === bean.id && previous.defaultsKey === defaultsKey;
  return {
    status: 'ready', beans, brews, bean, defaultsKey,
    form: preserve ? previous.form : conditionsForm(defaults),
    appliedSuggestionKey: preserve ? previous.appliedSuggestionKey : null,
  };
}

export function restoreTimer(snapshot: TimerSnapshot, previous: TimerState = { status: 'loading' }): TimerState {
  const { beans, brews, session } = snapshot;
  if (session) {
    const bean = beans.find((candidate) => candidate.id === session.beanId);
    if (!bean) throw new Error('計測中の豆が見つかりません。');
    return {
      status: 'running', bean, session,
      endedAt: previous.status === 'running' && previous.session.startedAt === session.startedAt && previous.session.beanId === session.beanId ? previous.endedAt : null,
    };
  }
  const selected = previous.status === 'ready' ? previous.bean.id : latestBrew(brews)?.beanId;
  const bean = beans.find((candidate) => candidate.id === selected) ?? beans[0];
  if (!bean) return { status: 'empty' };
  return prepareTimer(beans, brews, bean, previous.status === 'ready' ? previous : undefined);
}

export function timerSuggestion(state: ReadyState) {
  const suggestion = suggestNext(state.brews, state.bean.id);
  const source = latestBrew(state.brews.filter((brew) => brew.beanId === state.bean.id));
  return suggestion === null ? null : { ...suggestion, key: JSON.stringify([state.bean.id, source?.id, suggestion]) };
}

// 提案の動く項目を、条件の数字の下に描く差分にする。applied は提案を反映した後か。
export function suggestionDeltas(suggestion: Suggestion, applied: boolean): Partial<Record<ConditionField, Delta>> {
  const deltas: Partial<Record<ConditionField, Delta>> = {};
  for (const move of suggestion.changes.flatMap((change) => change.moves)) {
    const look = move.blocked ? 'blocked' : !move.applied ? 'manual' : applied ? 'applied' : 'pending';
    deltas[move.field] = { direction: move.direction, amount: move.amount, look };
  }
  return deltas;
}

// 提案の読み上げ。変更点ごとに「変える内容、根拠」を並べ、反映後は「反映済み」を足す。
export function spokenSuggestion(suggestion: Suggestion, applied: boolean): string {
  const lines = suggestion.changes.map(({ change, basis }) => `${change}、${basis}`);
  return [...lines, ...(applied ? ['反映済み'] : [])].join('。');
}

export function applySuggestion(state: ReadyState): ReadyState {
  const suggestion = timerSuggestion(state);
  if (!suggestion || suggestion.kind === 'keep' || suggestion.key === state.appliedSuggestionKey) return state;
  return { ...state, form: conditionsForm(suggestion.conditions), appliedSuggestionKey: suggestion.key };
}

export function addLap(session: TimerSession, now: number): TimerSession {
  return { ...session, laps: [...session.laps, nextLap(session.startedAt, now, session.laps, session.pours)] };
}

export function completedBrew(session: TimerSession, endedAt: number): NewBrew {
  return { ...session, durationSec: durationSeconds(session.startedAt, endedAt), notes: '' };
}

export function savedSessionBrew(brews: readonly Brew[], session: TimerSession): Brew | undefined {
  return brews.find((brew) => brew.beanId === session.beanId && brew.startedAt === session.startedAt);
}
