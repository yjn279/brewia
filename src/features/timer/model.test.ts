import type { Bean, Brew, TimerSession } from '@/domain/types';
import { APP_DEFAULT_CONDITIONS } from '@/logic/defaults';
import { elapsedSeconds } from '@/logic/timer';
import { addLap, applySuggestion, completedBrew, prepareTimer, restoreTimer, savedSessionBrew, suggestionLines, timerSuggestion } from './model';

const bean = (id: number): Bean => ({ id, name: `豆 ${id}`, roaster: '焙煎所', country: null, region: '', farm: '', variety: '', process: null, roast: null, priceJpy: null, notes: '', createdAt: id, updatedAt: id });
const beans = [bean(1), bean(2)];
const brew = (id: number, beanId: number, extra: Partial<Brew> = {}): Brew => ({ ...APP_DEFAULT_CONDITIONS, id, beanId, startedAt: id * 1000, durationSec: 150, laps: [], notes: '', taste: null, ...extra });
const session: TimerSession = { ...APP_DEFAULT_CONDITIONS, beanId: 2, startedAt: 1000, laps: [], pours: [{ time: 0, water: 50 }, { time: 30, water: 150 }] };

describe('タイマー画面の状態', () => {
  it('読み込み後、豆がなければ豆なしの表示になる', () => {
    expect(restoreTimer({ beans: [], brews: [], session: null }, { status: 'loading' })).toEqual({ status: 'empty' });
  });
  it('登録後は先頭の豆と既定値、起動時は直近の抽出の豆を選ぶ', () => {
    expect(restoreTimer({ beans, brews: [], session: null })).toMatchObject({ status: 'ready', bean: beans[0], form: { beanWeight: '15', waterWeight: '250', pours: [] } });
    expect(restoreTimer({ beans, brews: [brew(2, 2), brew(1, 1)], session: null })).toMatchObject({ status: 'ready', bean: beans[1] });
  });
  it('豆の選び直しで、その豆の前回の条件に切り替える', () => {
    const brews = [brew(2, 2, { waterWeight: 300 }), brew(1, 1, { waterWeight: 200 })];
    const state = prepareTimer(beans, brews, beans[0]);
    expect(prepareTimer(beans, brews, beans[1], state).form.waterWeight).toBe('300');
  });
  it('戻ってきたとき、豆の名前は更新し、編集中の条件は維持する', () => {
    const state = prepareTimer(beans, [], beans[0]);
    state.form.waterWeight = '280';
    const edited = { ...beans[0], name: '新しい名前' };
    expect(restoreTimer({ beans: [edited], brews: [], session: null }, state)).toMatchObject({ bean: edited, form: { waterWeight: '280' } });
  });
  it('記録の条件を編集して戻ると、その値を読み直す', () => {
    const state = prepareTimer(beans, [brew(1, 1)], beans[0]);
    expect(restoreTimer({ beans, brews: [brew(1, 1, { waterWeight: 300 })], session: null }, state)).toMatchObject({ form: { waterWeight: '300' } });
  });
  it('選択した豆が削除されていたら、残る豆を選び直す', () => {
    const state = prepareTimer(beans, [], beans[1]);
    expect(restoreTimer({ beans: [beans[0]], brews: [], session: null }, state)).toMatchObject({ bean: beans[0] });
    expect(restoreTimer({ beans: [], brews: [], session: null }, state)).toEqual({ status: 'empty' });
  });
  it('計測状態を復元し、経過時間は実時刻の差になる', () => {
    const restored = restoreTimer({ beans, brews: [], session });
    expect(restored).toEqual({ status: 'running', bean: beans[1], session, endedAt: null });
    expect(elapsedSeconds(session.startedAt, 12000)).toBe(11);
    expect(restoreTimer({ beans, brews: [], session }, { status: 'running', bean: beans[1], session, endedAt: 11000 })).toMatchObject({ endedAt: 11000 });
  });
  it('存在しない豆の計測状態は黙って別の豆にしない', () => {
    expect(() => restoreTimer({ beans: [], brews: [], session })).toThrow('豆が見つかりません');
  });
  it('2 回のラップと終了を、保存できる値へ変換する', () => {
    const first = addLap(session, 1500);
    const second = addLap(first, 31500);
    expect(second.laps).toEqual([{ number: 1, seconds: 0, water: 50 }, { number: 2, seconds: 30, water: 150 }]);
    expect(session.laps).toEqual([]);
    expect(completedBrew(second, 151600)).toMatchObject({ durationSec: 151, laps: second.laps, notes: '' });
    expect(addLap(second, 40000).laps[2].water).toBeNull();
    expect(() => completedBrew(session, 0)).toThrow();
  });
  it('味わい保存から提案反映へ進み、同じ提案を再反映しない', () => {
    const history = [brew(1, 1)];
    const state = prepareTimer(beans, history, beans[0]);
    expect(timerSuggestion(state)).toBeNull();
    const tasted = { ...state, brews: [brew(1, 1, { taste: { strength: 1, bias: -1 } })] };
    expect(timerSuggestion(tasted)).toMatchObject({ kind: 'adjust', reason: expect.stringContaining('濃かった') });
    const applied = applySuggestion(tasted);
    expect(applied.form.waterWeight).toBe('260');
    expect(applySuggestion(applied)).toBe(applied);
    expect(applySuggestion({ ...applied, form: { ...applied.form, waterWeight: '270' } }).form.waterWeight).toBe('270');
    const refreshed = prepareTimer(beans, tasted.brews, beans[0], applied);
    expect(applySuggestion(refreshed)).toBe(refreshed);
    const notesEdited = { ...refreshed, brews: refreshed.brews.map((item) => ({ ...item, notes: 'メモを修正' })) };
    expect(applySuggestion(notesEdited)).toBe(notesEdited);
    expect(history[0].waterWeight).toBe(250);
  });
  it('両軸 0 の提案には反映操作がない', () => {
    const state = prepareTimer(beans, [brew(1, 1, { taste: { strength: 0, bias: 0 } })], beans[0]);
    expect(timerSuggestion(state)?.kind).toBe('keep');
    expect(applySuggestion(state)).toBe(state);
  });
  it('保存済みの計測は、豆と開始時刻の両方で識別する', () => {
    expect(savedSessionBrew([brew(1, 1)], session)).toBeUndefined();
    expect(savedSessionBrew([brew(1, 2)], session)?.id).toBe(1);
  });
  it('提案の理由を、変える内容と根拠の行に分ける', () => {
    const state = prepareTimer(beans, [brew(1, 1, { grind: 5, waterTemp: 93, taste: { strength: 1, bias: 1 } })], beans[0]);
    const suggestion = timerSuggestion(state);
    if (!suggestion) throw new Error('提案がありません');
    expect(suggestionLines(suggestion.reason)).toEqual([
      { basis: '前回は濃かった', change: '湯量を 10 g 増やします', manual: false },
      { basis: '前回は苦味が強かった', change: '挽き目を 1 目盛り粗くし、湯温を 1 ℃ 下げます', manual: false },
    ]);
    expect(suggestionLines('前回はちょうどよかったため、この条件を続けます')).toEqual([{ basis: '前回はちょうどよかった', change: 'この条件を続けます', manual: false }]);
    expect(suggestionLines('これまでの記録から、湯量を 20 g 減らします。前回は酸味が強かったため、挽き目を 1 目盛り細かくしてください。')).toEqual([
      { basis: 'これまでの記録から', change: '湯量を 20 g 減らします', manual: false },
      { basis: '前回は酸味が強かった', change: '挽き目を 1 目盛り細かくしてください', manual: true },
    ]);
  });
  it('挽き目が未設定なら、挽き目の提案は自分で変える行になる', () => {
    const state = prepareTimer(beans, [brew(1, 1, { taste: { strength: 1, bias: -1 } })], beans[0]);
    const suggestion = timerSuggestion(state);
    if (!suggestion) throw new Error('提案がありません');
    expect(suggestionLines(suggestion.reason).map((line) => line.manual)).toEqual([false, true]);
  });
  it('想定外の形の理由は黙って表示しない', () => {
    expect(() => suggestionLines('湯量を増やします。')).toThrow('想定と違います');
  });
});
