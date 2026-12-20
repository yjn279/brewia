import type { Bean, Brew, NewBrew, TimerSession } from '@/domain/types';
import { defaultConditions, latestBrew } from '@/logic/defaults';
import { suggestNext } from '@/logic/suggest';
import { durationSeconds, nextLap } from '@/logic/timer';
import { conditionsForm, type ConditionsForm } from '@/components/conditions';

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

// manual は、条件に反映できず利用者が自分で変える内容（「〜してください」で終わる文）。
export type SuggestionLine = { change: string; basis: string; manual: boolean };

const REASON_SENTENCE = /^(前回は.+?)ため、(.+)$|^(これまでの記録から)、(.+)$/;

// 提案の理由の文を「何を変えるか」と「その根拠」の組に分ける。文の形は suggestNext が決める。
export function suggestionLines(reason: string): SuggestionLine[] {
  return reason.split('。').filter((sentence) => sentence !== '').map((sentence) => {
    const match = REASON_SENTENCE.exec(sentence);
    if (!match) throw new Error(`提案の理由の文の形が想定と違います: ${sentence}`);
    const change = match[2] ?? match[4];
    return { basis: match[1] ?? match[3], change, manual: change.endsWith('してください') };
  });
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
