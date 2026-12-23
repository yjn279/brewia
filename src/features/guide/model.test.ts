import type { Taste } from '@/domain/types';
import { suggestionDeltas, timerSuggestion } from '@/features/timer/model';
import { BEFORE_POURS, pageGap, practiceFriends, practicePour, practiceTimer, PRACTICE_CONDITIONS } from './model';

const deltasOf = (taste: Taste | null) => {
  const state = practiceTimer(PRACTICE_CONDITIONS, taste);
  const suggestion = timerSuggestion(state);
  return suggestion && { kind: suggestion.kind, deltas: suggestionDeltas(suggestion, state.conditions, false) };
};

describe('案内の練習', () => {
  it('最初に押すと時計が動き始め、押すたびに注ぎ始めと注ぎ終わりを交互に記録し、3 投目を注ぎ終わると止まる', () => {
    const first = practicePour(BEFORE_POURS, 1000);
    expect(first).toEqual({ startedAt: 1000, endedAt: null, pours: [{ start: 0, end: null, water: null }] });
    const last = [11_000, 31_000, 41_000, 61_000].reduce(practicePour, first);
    expect(last).toMatchObject({ endedAt: null, pours: [{ start: 0, end: 10 }, { start: 30, end: 40 }, { start: 60, end: null }] });
    const ended = practicePour(last, 71_000);
    expect(ended).toMatchObject({ endedAt: 71_000, pours: [{ end: 10 }, { end: 40 }, { start: 60, end: 70 }] });
    expect(practicePour(ended, 91_000)).toBe(ended);
  });
  it('味わいを選ばずに次の一杯へ来たら、酸味として提案する', () => {
    expect(deltasOf(null)).toEqual({ kind: 'adjust', deltas: { grind: { direction: 'down', amount: 17, look: 'pending' }, waterTemp: { direction: 'up', amount: 93, look: 'pending' } } });
  });
  it('選んだ味わいを、タイマーと同じ計算で提案にする', () => {
    expect(deltasOf({ strength: 1, bias: 0 })).toEqual({ kind: 'adjust', deltas: { waterWeight: { direction: 'up', amount: 265, look: 'pending' } } });
    expect(deltasOf({ strength: 0, bias: 0 })).toEqual({ kind: 'keep', deltas: {} });
  });
  it('一緒に飲んだ人の見本に、自分と同じ名前を出さない', () => {
    expect(practiceFriends('').map(({ name }) => name)).toEqual(['はるか', 'ゆい']);
    expect(practiceFriends('はるか').map(({ name }) => name)).toEqual(['ゆい', 'りく']);
  });
  it('1 文と部品の間は、入るなら決めた値、低い画面では下限まで詰める', () => {
    expect([pageGap(200, 48, 24), pageGap(30, 48, 24), pageGap(-10, 48, 24)]).toEqual([48, 30, 24]);
  });
});
