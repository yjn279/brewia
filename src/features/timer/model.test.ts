import type { Bean, Brew, TimerSession } from '@/domain/types';
import { FIRST_POUR } from '@/logic/pours';
import { elapsedSeconds } from '@/logic/timer';
import { advanceSession, applySuggestion, completedBrew, editCondition, prepareTimer, previousBrew, restoreTimer, savedSessionBrew, spokenSuggestion, suggestionApplicable, suggestionDeltas, timerSuggestion, type TimerState } from './model';

const bean = (id: number): Bean => ({ id, name: `豆 ${id}`, roaster: '焙煎所', country: null, region: '', farm: '', variety: '', process: null, roast: null, priceJpy: null, notes: '', createdAt: id, updatedAt: id });
const beans = [bean(1), bean(2)];
const conditions = { beanWeight: 15, waterWeight: 250, grind: null, waterTemp: null };
const brew = (id: number, beanId: number | null, extra: Partial<Brew> = {}): Brew => ({ ...conditions, id, beanId, startedAt: id * 1000, durationSec: 150, pours: [], notes: '', taste: null, guests: [], ...extra });
const session: TimerSession = { ...conditions, beanId: 2, startedAt: 1000, pours: [FIRST_POUR] };

describe('タイマー画面の状態', () => {
  it('豆も記録もなければ、豆なし・条件はすべて空欄で始められる', () => {
    expect(restoreTimer({ beans: [], brews: [], session: null }, { status: 'loading' })).toMatchObject({
      status: 'ready', bean: null, form: { beanWeight: '', waterWeight: '', grind: '', waterTemp: '' },
    });
  });
  it('起動時は直近の抽出の豆（豆なしを含む）、抽出がなければ最も新しく登録した豆を選ぶ', () => {
    expect(restoreTimer({ beans, brews: [], session: null })).toMatchObject({ status: 'ready', bean: beans[1], form: { beanWeight: '', waterWeight: '' } });
    expect(restoreTimer({ beans, brews: [brew(2, 1), brew(1, 2)], session: null })).toMatchObject({ status: 'ready', bean: beans[0] });
    expect(restoreTimer({ beans, brews: [brew(2, null), brew(1, 1)], session: null })).toMatchObject({ status: 'ready', bean: null, form: { waterWeight: '250' } });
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
  it('続けて打った条件は、それぞれそのときの状態に重なり、読み直しのあとも残る', () => {
    const state = prepareTimer(beans, [brew(1, 1)], beans[0]);
    const typed = editCondition(editCondition(state, 'waterWeight', '2'), 'waterWeight', '25');
    const both = editCondition(typed, 'waterTemp', '9');
    expect(both).toMatchObject({ form: { beanWeight: '15', waterWeight: '25', waterTemp: '9' } });
    const edited = { ...beans[0], name: '新しい名前' };
    expect(restoreTimer({ beans: [edited, beans[1]], brews: [brew(1, 1)], session: null }, both)).toMatchObject({
      bean: edited, form: { waterWeight: '25', waterTemp: '9' },
    });
  });
  it('条件の書き換えは、用意の状態でだけ受け止める', () => {
    const running: TimerState = { status: 'running', bean: beans[1], session, endedAt: null };
    expect(editCondition(running, 'waterWeight', '300')).toBe(running);
    const loading: TimerState = { status: 'loading' };
    expect(editCondition(loading, 'waterWeight', '300')).toBe(loading);
  });
  it('記録の条件を編集して戻ると、その値を読み直す', () => {
    const state = prepareTimer(beans, [brew(1, 1)], beans[0]);
    expect(restoreTimer({ beans, brews: [brew(1, 1, { waterWeight: 300 })], session: null }, state)).toMatchObject({ form: { waterWeight: '300' } });
  });
  it('選択した豆が削除されていたら、初期値の豆を選び直す。豆なしの選択はそのまま', () => {
    const state = prepareTimer(beans, [], beans[1]);
    expect(restoreTimer({ beans: [beans[0]], brews: [], session: null }, state)).toMatchObject({ bean: beans[0] });
    expect(restoreTimer({ beans: [], brews: [], session: null }, state)).toMatchObject({ status: 'ready', bean: null });
    expect(restoreTimer({ beans, brews: [], session: null }, prepareTimer(beans, [], null))).toMatchObject({ bean: null });
  });
  it('豆なしを選ぶと、豆なしの前回の条件と味わいを使う', () => {
    const brews = [brew(1, null, { waterWeight: 230, taste: { strength: 1, bias: 0 } }), brew(2, 1, { waterWeight: 300 })];
    const state = prepareTimer(beans, brews, null);
    expect(state.form.waterWeight).toBe('230');
    expect(previousBrew(state)?.id).toBe(1);
    expect(timerSuggestion(state)?.conditions.waterWeight).toBe(245);
  });
  it('計測状態を復元し、経過時間は実時刻の差になる', () => {
    const restored = restoreTimer({ beans, brews: [], session });
    expect(restored).toEqual({ status: 'running', bean: beans[1], session, endedAt: null });
    expect(elapsedSeconds(session.startedAt, 12000)).toBe(11);
    expect(restoreTimer({ beans, brews: [], session }, { status: 'running', bean: beans[1], session, endedAt: 11000 })).toMatchObject({ endedAt: 11000 });
  });
  it('豆なしの計測状態を復元する', () => {
    expect(restoreTimer({ beans, brews: [], session: { ...session, beanId: null } })).toMatchObject({ status: 'running', bean: null });
  });
  it('存在しない豆の計測状態は黙って別の豆にしない', () => {
    expect(() => restoreTimer({ beans: [], brews: [], session })).toThrow('豆が見つかりません');
  });
  it('投目のボタンと終了を、保存できる値へ変換する', () => {
    const first = advanceSession(session, 21500);
    const second = advanceSession(first, 31500);
    expect(second.pours).toEqual([{ start: 0, end: 20, water: null }, { start: 30, end: null, water: null }]);
    expect(session.pours).toEqual([FIRST_POUR]);
    expect(completedBrew(second, 151600)).toEqual({
      beanId: 2, startedAt: 1000, ...conditions, durationSec: 151, notes: '',
      pours: [{ start: 0, end: 20, water: null }, { start: 30, end: 150, water: null }],
    });
    expect(completedBrew(advanceSession(second, 40000), 151600).pours[1].end).toBe(40);
    expect(() => completedBrew(session, 0)).toThrow();
  });
  it('味わい保存から提案反映へ進み、同じ提案を再反映しない', () => {
    const history = [brew(1, 1)];
    const state = prepareTimer(beans, history, beans[0]);
    expect(timerSuggestion(state)).toBeNull();
    const tasted = { ...state, brews: [brew(1, 1, { taste: { strength: 1, bias: -1 } })] };
    expect(timerSuggestion(tasted)).toMatchObject({ kind: 'adjust', changes: [{ basis: '前回は濃かった', change: '湯量を 15 g 増やします', applied: true }, { basis: '前回は酸っぱかった', change: '挽き目を 1 クリック細かくしてください', applied: false }] });
    const applied = applySuggestion(tasted);
    expect(applied.form.waterWeight).toBe('265');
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
  it('終了後の状態は、保存した抽出が残っていれば読み直しで保ち（豆と抽出は今の内容にする）、消えていれば用意に戻る', () => {
    const finished: TimerState = { status: 'finished', bean: beans[1], brew: brew(5, 2), guestNames: ['ゆう'], selfName: null };
    const renamed = { ...beans[1], name: '新しい名前' };
    const tasted = brew(5, 2, { notes: '記録のタブで書いた' });
    expect(restoreTimer({ beans: [beans[0], renamed], brews: [tasted], session: null }, finished)).toEqual({ ...finished, bean: renamed, brew: tasted });
    expect(restoreTimer({ beans: [beans[0]], brews: [brew(5, null)], session: null }, finished)).toEqual({ ...finished, bean: null, brew: brew(5, null) });
    expect(restoreTimer({ beans, brews: [brew(1, 1)], session: null }, finished)).toMatchObject({ status: 'ready', bean: beans[0] });
  });
  it('保存済みの計測は開始時刻で識別する（保存のあとに豆が消えて豆なしになっていても）', () => {
    expect(savedSessionBrew([brew(2, 2)], session)).toBeUndefined();
    expect(savedSessionBrew([brew(1, 2)], session)?.id).toBe(1);
    expect(savedSessionBrew([brew(1, null)], session)?.id).toBe(1);
  });
});

describe('提案の見せ方', () => {
  const prepared = (taste: Brew['taste'], extra: Partial<Brew> = {}) => {
    const state = restoreTimer({ beans, brews: [brew(1, 1, { taste, grind: 10, waterTemp: 92, ...extra })], session: null });
    if (state.status !== 'ready') throw new Error('準備の状態になりません');
    const suggestion = timerSuggestion(state);
    if (!suggestion) throw new Error('提案がありません');
    return { form: state.form, suggestion };
  };
  const ready = (taste: Brew['taste'], extra: Partial<Brew> = {}) => prepared(taste, extra).suggestion;
  it('反映できる項目は、反映したあとの値を添え、反映前と反映後で見た目を変える', () => {
    const { form, suggestion } = prepared({ strength: 1, bias: -1 });
    expect(suggestionDeltas(suggestion, form, false)).toEqual({
      waterWeight: { direction: 'up', value: '265', look: 'pending' },
      grind: { direction: 'down', value: '9', look: 'pending' },
      waterTemp: { direction: 'up', value: '93', look: 'pending' },
    });
    expect(suggestionDeltas(suggestion, form, true)?.waterWeight).toEqual({ direction: 'up', value: '265', look: 'applied' });
  });
  it('反映できる項目の向きは、いまの欄の値から反映したあとの値へ向き、同じ・空・誤りの欄には出さない', () => {
    const { form, suggestion } = prepared({ strength: 0, bias: -1 });
    const waterTemp = (value: string) => suggestionDeltas(suggestion, { ...form, waterTemp: value }, false)?.waterTemp;
    expect(waterTemp('95')).toEqual({ direction: 'down', value: '93', look: 'pending' });
    expect(waterTemp('90')).toEqual({ direction: 'up', value: '93', look: 'pending' });
    expect(waterTemp('93')).toBeUndefined();
    expect(waterTemp('')).toBeUndefined();
    expect(waterTemp('200')).toBeUndefined();
    expect(suggestionDeltas(suggestion, { ...form, waterTemp: '93' }, false)?.grind).toEqual({ direction: 'down', value: '9', look: 'pending' });
    expect(suggestionDeltas(suggestion, { ...form, waterTemp: '95' }, true)?.waterTemp).toEqual({ direction: 'up', value: '93', look: 'applied' });
  });
  it('反映のボタンは、反映する前で、反映すると欄が変わるときだけ出す', () => {
    const { form, suggestion } = prepared({ strength: 0, bias: -1 });
    expect(suggestionApplicable(suggestion, form, false)).toBe(true);
    expect(suggestionApplicable(suggestion, { ...form, waterTemp: '93' }, false)).toBe(true);
    expect(suggestionApplicable(suggestion, { ...form, grind: '9', waterTemp: '93' }, false)).toBe(false);
    expect(suggestionApplicable(suggestion, { ...form, grind: '9', waterTemp: '' }, false)).toBe(true);
    expect(suggestionApplicable(suggestion, form, true)).toBe(false);
    expect(suggestionApplicable(ready({ strength: 0, bias: 0 }), form, false)).toBe(false);
  });
  it('挽き目が未設定なら手元で合わせる量、動かせなければ不可の印、豆量は向きだけで、欄の値によらない', () => {
    const manual = prepared({ strength: 0, bias: -1 }, { grind: null });
    expect(suggestionDeltas(manual.suggestion, manual.form, true)?.grind).toEqual({ direction: 'down', value: '1', look: 'manual' });
    expect(suggestionDeltas(manual.suggestion, { ...manual.form, grind: '5' }, false)?.grind).toEqual({ direction: 'down', value: '1', look: 'manual' });
    const blocked = prepared({ strength: 0, bias: -1 }, { grind: 0 });
    expect(suggestionDeltas(blocked.suggestion, { ...blocked.form, grind: '3' }, false)).toEqual({ grind: { direction: 'down', value: null, look: 'blocked' } });
    const bean = prepared({ strength: -1, bias: 0 }, { beanWeight: 15, waterWeight: 25 });
    expect(suggestionDeltas(bean.suggestion, bean.form, false)).toEqual({ beanWeight: { direction: 'up', value: null, look: 'manual' } });
  });
  it('続けるときは差分がなく、読み上げで続けることを伝える', () => {
    const suggestion = ready({ strength: 0, bias: 0 });
    expect(suggestionDeltas(suggestion, { beanWeight: '15', waterWeight: '250', grind: '10', waterTemp: '92' }, false)).toBeUndefined();
    expect(spokenSuggestion(suggestion, false)).toBe('この条件を続けます、前回はちょうどよかった');
  });
  it('読み上げは変更点の文と根拠を並べ、反映後は反映済みを足す', () => {
    const suggestion = ready({ strength: 1, bias: 0 });
    expect(spokenSuggestion(suggestion, false)).toBe('湯量を 15 g 増やします、前回は濃かった');
    expect(spokenSuggestion(suggestion, true)).toBe('湯量を 15 g 増やします、前回は濃かった。反映済み');
  });
});
