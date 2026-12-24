import { SELF_ID } from '@/domain/people';
import type { Bean, Brew, BrewConditions, Person, TimerSession } from '@/domain/types';
import { FIRST_POUR } from '@/logic/pours';
import { elapsedSeconds } from '@/logic/timer';
import { abandonedTimer, advanceSession, applySuggestion, chooseBean, completedBrew, editCondition, flightTaste, prepareTimer, previousBrew, restoreTimer, savedSessionBrew, spokenSuggestion, suggestionDeltas, timerSuggestion, timerTip, type FinishedState, type ReadyState, type TimerState } from './model';

const bean = (id: number): Bean => ({ id, name: `豆 ${id}`, roaster: '焙煎所', country: null, region: '', farm: '', variety: '', process: null, roast: null, priceJpy: null, notes: '', createdAt: id, updatedAt: id });
const beans = [bean(1), bean(2)];
const conditions = { beanWeight: 15, waterWeight: 250, grind: null, waterTemp: null };
const brew = (id: number, beanId: number | null, extra: Partial<Brew> = {}): Brew => ({ ...conditions, id, beanId, startedAt: id * 1000, durationSec: 150, pours: [], notes: '', tastes: [], invites: [], ...extra });
const own = (strength: number, bias: number) => [{ personId: SELF_ID, taste: { strength, bias }, notes: '' }];
const people: Person[] = [{ id: SELF_ID, name: 'ゆう', counts: [] }];
const session: TimerSession = { ...conditions, beanId: 2, startedAt: 1000, pours: [FIRST_POUR] };

const editConditions = (state: ReadyState, change: Partial<BrewConditions>): ReadyState => ({ ...state, conditions: { ...state.conditions, ...change } });

describe('タイマー画面の状態', () => {
  it('豆も記録もなければ、豆なし・条件はすべて空欄で始められる', () => {
    expect(restoreTimer({ beans: [], brews: [], people, session: null }, { status: 'loading' })).toMatchObject({
      status: 'ready', bean: null, conditions: { beanWeight: null, waterWeight: null, grind: null, waterTemp: null },
    });
  });
  it('起動時は直近の抽出の豆（豆なしを含む）、抽出がなければ最も新しく登録した豆を選ぶ', () => {
    expect(restoreTimer({ beans, brews: [], people, session: null })).toMatchObject({ status: 'ready', bean: beans[1], conditions: { beanWeight: null, waterWeight: null } });
    expect(restoreTimer({ beans, brews: [brew(2, 1), brew(1, 2)], people, session: null })).toMatchObject({ status: 'ready', bean: beans[0] });
    expect(restoreTimer({ beans, brews: [brew(2, null), brew(1, 1)], people, session: null })).toMatchObject({ status: 'ready', bean: null, conditions: { waterWeight: 250 } });
  });
  it('豆の選び直しで、その豆の前回の条件に切り替える', () => {
    const brews = [brew(2, 2, { waterWeight: 300 }), brew(1, 1, { waterWeight: 200 })];
    const state = prepareTimer(beans, brews, beans[0]);
    expect(prepareTimer(beans, brews, beans[1], state).conditions.waterWeight).toBe(300);
  });
  it('戻ってきたとき、豆の名前は更新し、編集中の条件は維持する', () => {
    const state = editCondition(prepareTimer(beans, [], beans[0]), 'waterWeight', 280);
    const edited = { ...beans[0], name: '新しい名前' };
    expect(restoreTimer({ beans: [edited], brews: [], people, session: null }, state)).toMatchObject({ bean: edited, conditions: { waterWeight: 280 } });
  });
  it('続けて変えた条件は、それぞれそのときの状態に重なり、読み直しのあとも残る', () => {
    const state = prepareTimer(beans, [brew(1, 1)], beans[0]);
    const typed = editCondition(editCondition(state, 'waterWeight', 251), 'waterWeight', 252);
    const both = editCondition(typed, 'waterTemp', 90);
    expect(both).toMatchObject({ conditions: { beanWeight: 15, waterWeight: 252, waterTemp: 90 } });
    const edited = { ...beans[0], name: '新しい名前' };
    expect(restoreTimer({ beans: [edited, beans[1]], brews: [brew(1, 1)], people, session: null }, both)).toMatchObject({
      bean: edited, conditions: { waterWeight: 252, waterTemp: 90 },
    });
  });
  it('条件の書き換えは、用意の状態でだけ受け止める', () => {
    const running: TimerState = { status: 'running', bean: beans[1], session, endedAt: null, saveFailed: false };
    expect(editCondition(running, 'waterWeight', 300)).toBe(running);
    const loading: TimerState = { status: 'loading' };
    expect(editCondition(loading, 'waterWeight', 300)).toBe(loading);
  });
  it('記録の条件を編集して戻ると、その値を読み直す', () => {
    const state = prepareTimer(beans, [brew(1, 1)], beans[0]);
    expect(restoreTimer({ beans, brews: [brew(1, 1, { waterWeight: 300 })], people, session: null }, state)).toMatchObject({ conditions: { waterWeight: 300 } });
  });
  it('選択した豆が削除されていたら、初期値の豆を選び直す。豆なしの選択はそのまま', () => {
    const state = prepareTimer(beans, [], beans[1]);
    expect(restoreTimer({ beans: [beans[0]], brews: [], people, session: null }, state)).toMatchObject({ bean: beans[0] });
    expect(restoreTimer({ beans: [], brews: [], people, session: null }, state)).toMatchObject({ status: 'ready', bean: null });
    expect(restoreTimer({ beans, brews: [], people, session: null }, prepareTimer(beans, [], null))).toMatchObject({ bean: null });
  });
  it('豆なしを選ぶと、豆なしの前回の条件と味わいを使う', () => {
    const brews = [brew(1, null, { waterWeight: 230, tastes: own(1, 0) }), brew(2, 1, { waterWeight: 300 })];
    const state = prepareTimer(beans, brews, null);
    expect(state.conditions.waterWeight).toBe(230);
    expect(previousBrew(state)?.id).toBe(1);
    expect(timerSuggestion(state)?.conditions.waterWeight).toBe(245);
  });
  it('計測状態を復元し、経過時間は実時刻の差になる', () => {
    const restored = restoreTimer({ beans, brews: [], people, session });
    expect(restored).toEqual({ status: 'running', bean: beans[1], session, endedAt: null, saveFailed: false });
    expect(elapsedSeconds(session.startedAt, 12000)).toBe(11);
    expect(restoreTimer({ beans, brews: [], people, session }, { status: 'running', bean: beans[1], session, endedAt: 11000, saveFailed: true })).toMatchObject({ endedAt: 11000, saveFailed: true });
  });
  it('豆なしの計測状態を復元する', () => {
    expect(restoreTimer({ beans, brews: [], people, session: { ...session, beanId: null } })).toMatchObject({ status: 'running', bean: null });
  });
  it('存在しない豆の計測状態は黙って別の豆にしない', () => {
    expect(() => restoreTimer({ beans: [], brews: [], people, session })).toThrow('豆が見つかりません');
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
    const tasted = { ...state, brews: [brew(1, 1, { tastes: own(1, -1) })] };
    expect(timerSuggestion(tasted)).toMatchObject({ kind: 'adjust', changes: [{ basis: '前回は濃かった', change: '湯量を 15 g 増やします', applied: true }, { basis: '前回は酸っぱかった', change: '挽き目を 1 クリック細かくしてください', applied: false }] });
    const applied = applySuggestion(tasted);
    expect(applied.conditions.waterWeight).toBe(265);
    expect(applySuggestion(applied)).toBe(applied);
    expect(applySuggestion(editConditions(applied, { waterWeight: 270 })).conditions.waterWeight).toBe(270);
    const refreshed = prepareTimer(beans, tasted.brews, beans[0], applied);
    expect(applySuggestion(refreshed)).toBe(refreshed);
    const notesEdited = { ...refreshed, brews: refreshed.brews.map((item) => ({ ...item, notes: 'メモを修正' })) };
    expect(applySuggestion(notesEdited)).toBe(notesEdited);
    expect(history[0].waterWeight).toBe(250);
  });
  it('次の操作の吹き出しは、用意では数字か反映、計測中は投目のボタンの次の役目の、どれか 1 つになる', () => {
    expect(timerTip({ status: 'loading' })).toBeNull();
    expect(timerTip(prepareTimer([], [], null))).toBe('number');
    expect(timerTip(prepareTimer(beans, [brew(1, 1, { tastes: own(0, 0) })], beans[0]))).toBe('number');
    const suggested = prepareTimer(beans, [brew(1, 1, { tastes: own(1, 0) })], beans[0]);
    expect(timerTip(suggested)).toBe('apply');
    expect(timerTip(applySuggestion(suggested))).toBe('number');
    const running = (now: TimerSession, endedAt: number | null = null): TimerState => ({ status: 'running', bean: beans[1], session: now, endedAt, saveFailed: false });
    expect(timerTip(running(session))).toBe('pourEnd');
    expect(timerTip(running(advanceSession(session, 21000)))).toBe('pourStart');
    expect(timerTip(running(advanceSession(advanceSession(session, 21000), 41000)))).toBe('pourEnd');
    expect(timerTip(running(session, 21000))).toBeNull();
    expect(timerTip({ status: 'finished', bean: beans[1], brew: brew(5, 2), people, session })).toBeNull();
  });
  it('両軸 0 の提案には反映操作がない', () => {
    const state = prepareTimer(beans, [brew(1, 1, { tastes: own(0, 0) })], beans[0]);
    expect(timerSuggestion(state)?.kind).toBe('keep');
    expect(applySuggestion(state)).toBe(state);
  });
  it('終了後の状態は、保存した抽出が残っていれば読み直しで保ち（豆・抽出・人は今の内容にする）、消えていれば用意に戻る', () => {
    const finished: TimerState = { status: 'finished', bean: beans[1], brew: brew(5, 2), people: [], session };
    const renamed = { ...beans[1], name: '新しい名前' };
    const tasted = brew(5, 2, { notes: '記録のタブで書いた' });
    expect(restoreTimer({ beans: [beans[0], renamed], brews: [tasted], people, session: null }, finished)).toEqual({ ...finished, bean: renamed, brew: tasted, people });
    expect(restoreTimer({ beans: [beans[0]], brews: [brew(5, null)], people, session: null }, finished)).toEqual({ ...finished, bean: null, brew: brew(5, null), people });
    expect(restoreTimer({ beans, brews: [brew(1, 1)], people, session: null }, finished)).toMatchObject({ status: 'ready', bean: beans[0] });
  });
  it('計測をやめると、豆と条件が開始する前のままになる', () => {
    const measured = { ...session, waterWeight: 260, grind: 12 };
    expect(abandonedTimer(beans, [brew(1, 2)], { status: 'running', bean: beans[1], session: measured, endedAt: null, saveFailed: false })).toMatchObject({
      status: 'ready', bean: beans[1], conditions: { beanWeight: 15, waterWeight: 260, grind: 12, waterTemp: null },
    });
  });
  it('豆を選ぶ面で登録した豆は、登録する前の一覧を読み直したあとでも選ばれる。同じ豆と、用意でないときは何も変えない', () => {
    const added = bean(3);
    const refreshed = restoreTimer({ beans, brews: [brew(1, 1)], people, session: null }, prepareTimer(beans, [brew(1, 1)], beans[0]));
    expect(chooseBean(refreshed, added, [added, ...beans])).toMatchObject({ status: 'ready', bean: added, beans: [added, ...beans], conditions: { waterWeight: 250 } });
    expect(chooseBean(refreshed, beans[0], beans)).toBe(refreshed);
    const running: TimerState = { status: 'running', bean: beans[1], session, endedAt: null, saveFailed: false };
    expect(chooseBean(running, added, [added, ...beans])).toBe(running);
  });
  it('丸を飛ばすのは、用意がその一杯を前回とし、自分の味わいがあるときだけ', () => {
    const tasted = brew(5, 2, { tastes: own(1, 0) });
    const page: FinishedState = { status: 'finished', bean: beans[1], brew: brew(5, 2), people, session };
    expect(flightTaste(prepareTimer(beans, [tasted], beans[1]), page)).toEqual({ strength: 1, bias: 0 });
    expect(flightTaste(prepareTimer(beans, [tasted], beans[0]), page)).toBeNull();
    expect(flightTaste(prepareTimer(beans, [brew(5, 2)], beans[1]), page)).toBeNull();
    expect(flightTaste(page, page)).toBeNull();
  });
  it('保存済みの計測は開始時刻で識別する（保存のあとに豆が消えて豆なしになっていても）', () => {
    expect(savedSessionBrew([brew(2, 2)], session)).toBeUndefined();
    expect(savedSessionBrew([brew(1, 2)], session)?.id).toBe(1);
    expect(savedSessionBrew([brew(1, null)], session)?.id).toBe(1);
  });
});

describe('提案の見せ方と反映', () => {
  const ready = (tastes: Brew['tastes'], extra: Partial<Brew> = {}): ReadyState => {
    const state = restoreTimer({ beans, brews: [brew(1, 1, { tastes, grind: 10, waterTemp: 92, ...extra })], people, session: null });
    if (state.status !== 'ready') throw new Error('準備の状態になりません');
    return state;
  };
  // いま画面に出る動きと読み上げ。
  const shown = (state: ReadyState) => {
    const suggestion = timerSuggestion(state);
    if (!suggestion) throw new Error('提案がありません');
    const deltas = suggestionDeltas(suggestion, state.conditions, suggestion.key === state.appliedSuggestionKey);
    return { deltas, spoken: spokenSuggestion(suggestion, deltas) };
  };

  it('反映できる項目は、反映したあとの値を添える', () => {
    expect(shown(ready(own(1, -1)))).toEqual({
      deltas: {
        waterWeight: { direction: 'up', amount: 265, look: 'pending' },
        grind: { direction: 'down', amount: 9, look: 'pending' },
        waterTemp: { direction: 'up', amount: 93, look: 'pending' },
      },
      spoken: '湯量を 265 g に上げる、前回は濃かった。挽き目を 9 クリック に下げる、湯温を 93 ℃ に上げる、前回は酸っぱかった',
    });
  });
  it('動きと読み上げは、いまの値から反映したあとの値へ向き、同じ値と未入力の項目には出さない', () => {
    const state = ready(own(0, -1));
    const waterTemp = (value: number | null) => shown(editConditions(state, { waterTemp: value }));
    expect(waterTemp(95)).toMatchObject({ deltas: { waterTemp: { direction: 'down', amount: 93, look: 'pending' } }, spoken: '挽き目を 9 クリック に下げる、湯温を 93 ℃ に下げる、前回は酸っぱかった' });
    expect(waterTemp(90)).toMatchObject({ deltas: { waterTemp: { direction: 'up', amount: 93, look: 'pending' } } });
    for (const value of [93, null]) {
      expect(waterTemp(value)).toEqual({ deltas: { grind: { direction: 'down', amount: 9, look: 'pending' } }, spoken: '挽き目を 9 クリック に下げる、前回は酸っぱかった' });
    }
    expect(shown(editConditions(state, { grind: 9, waterTemp: 93 }))).toEqual({ deltas: {}, spoken: '' });
  });
  it('反映で変わるのは、変わったあとの値を出している項目だけで、手で書き換えた項目と未入力に戻した項目は変えない', () => {
    const edited = editConditions(ready(own(0, -1)), { beanWeight: 18, waterWeight: 280, waterTemp: null });
    const applied = applySuggestion(edited);
    expect(applied.conditions).toEqual({ beanWeight: 18, waterWeight: 280, grind: 9, waterTemp: null });
    expect(shown(applied)).toEqual({ deltas: {}, spoken: '' });
    expect(shown(editConditions(applied, { grind: 12 }))).toEqual({ deltas: {}, spoken: '' });
  });
  it('すべての項目が提案と同じ値なら、反映しても何も変わらない', () => {
    const same = editConditions(ready(own(0, -1)), { grind: 9, waterTemp: 93 });
    expect(applySuggestion(same)).toBe(same);
  });
  it('挽き目が未入力なら手元で合わせる量、動かせなければ不可の印、豆量は向きだけで、いまの値と反映によらない', () => {
    const manual = ready(own(1, -1), { grind: null });
    const grind = { direction: 'down', amount: 1, look: 'manual' };
    expect(shown(manual)).toMatchObject({ deltas: { grind }, spoken: '湯量を 265 g に上げる、前回は濃かった。挽き目を 1 クリック細かくしてください、前回は酸っぱかった' });
    expect(shown(editConditions(manual, { grind: 5 })).deltas).toMatchObject({ grind });
    expect(shown(applySuggestion(manual))).toEqual({ deltas: { grind }, spoken: '挽き目を 1 クリック細かくしてください、前回は酸っぱかった' });
    const blocked = editConditions(ready(own(0, -1), { grind: 0 }), { grind: 3 });
    expect(shown(blocked).deltas).toEqual({ grind: { direction: 'down', amount: null, look: 'blocked' } });
    expect(applySuggestion(blocked)).toBe(blocked);
    expect(shown(ready(own(-1, 0), { beanWeight: 15, waterWeight: 25 })).deltas).toEqual({ beanWeight: { direction: 'up', amount: null, look: 'manual' } });
  });
  it('続けるときは動きがなく、読み上げで続けることを伝える', () => {
    expect(shown(ready(own(0, 0)))).toEqual({ deltas: {}, spoken: 'この条件を続けます、前回はちょうどよかった' });
  });
});
