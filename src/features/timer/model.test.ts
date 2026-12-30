import { SELF_ID } from '@/domain/people';
import type { Bean, Brew, BrewConditions, Person, Preset, TimerSession } from '@/domain/types';
import { shownFields } from '@/components/conditions';
import { FIRST_PRESET } from '@/db/repository';
import { ALL_GEAR } from '@/logic/defaults';
import { FIRST_POUR } from '@/logic/pours';
import { elapsedSeconds } from '@/logic/timer';
import { abandonedTimer, advanceSession, applySuggestion, chooseBean, choosePreset, completedBrew, editCondition, flightTaste, plannedPours, prepareTimer, previousBrew, restoreTimer, savedSessionBrew, sessionPlan, startSession, tasteTips, timerSuggestion, timerTips, knownTips, pourTarget, type FinishedState, type ReadyState, type TimerState } from './model';

const bean = (id: number): Bean => ({ id, name: `豆 ${id}`, roaster: '焙煎所', country: null, region: '', farm: '', variety: '', process: null, roast: null, priceJpy: null, notes: '', createdAt: id, updatedAt: id });
const beans = [bean(1), bean(2)];
const conditions = { beanWeight: 15, waterWeight: 250, grind: null, waterTemp: null };
const brew = (id: number, beanId: number | null, extra: Partial<Brew> = {}): Brew => ({ ...conditions, id, beanId, startedAt: id * 1000, durationSec: 150, pours: [], notes: '', tastes: [], invites: [], ...extra });
const own = (strength: number, bias: number) => [{ personId: SELF_ID, taste: { strength, bias }, notes: '' }];
const gear = ALL_GEAR;
const people: Person[] = [{ id: SELF_ID, name: 'ゆう', counts: [] }];
const session: TimerSession = { ...conditions, beanId: 2, startedAt: 1000, pours: [FIRST_POUR], preset: null };

const editConditions = (state: ReadyState, change: Partial<BrewConditions>): ReadyState => ({ ...state, conditions: { ...state.conditions, ...change } });

describe('タイマー画面の状態', () => {
  it('豆も記録もなければ、豆なし・条件はすべて空欄で始められる', () => {
    expect(restoreTimer({ beans: [], brews: [], presets: [], people, gear, session: null }, { status: 'loading' })).toMatchObject({
      status: 'ready', bean: null, conditions: { beanWeight: null, waterWeight: null, grind: null, waterTemp: null },
    });
  });
  it('起動時は直近の抽出の豆（豆なしを含む）、抽出がなければ最も新しく登録した豆を選ぶ', () => {
    expect(restoreTimer({ beans, brews: [], presets: [], people, gear, session: null })).toMatchObject({ status: 'ready', bean: beans[1], conditions: { beanWeight: null, waterWeight: null } });
    expect(restoreTimer({ beans, brews: [brew(2, 1), brew(1, 2)], presets: [], people, gear, session: null })).toMatchObject({ status: 'ready', bean: beans[0] });
    expect(restoreTimer({ beans, brews: [brew(2, null), brew(1, 1)], presets: [], people, gear, session: null })).toMatchObject({ status: 'ready', bean: null, conditions: { waterWeight: 250 } });
  });
  it('豆の選び直しで、その豆の前回の条件に切り替える', () => {
    const brews = [brew(2, 2, { waterWeight: 300 }), brew(1, 1, { waterWeight: 200 })];
    const state = prepareTimer({ beans, brews, presets: [], gear }, beans[0]);
    expect(prepareTimer({ beans, brews, presets: [], gear }, beans[1], state).conditions.waterWeight).toBe(300);
  });
  it('戻ってきたとき、豆の名前は更新し、編集中の条件は維持する', () => {
    const state = editCondition(prepareTimer({ beans, brews: [], presets: [], gear }, beans[0]), 'waterWeight', 280);
    const edited = { ...beans[0], name: '新しい名前' };
    expect(restoreTimer({ beans: [edited], brews: [], presets: [], people, gear, session: null }, state)).toMatchObject({ bean: edited, conditions: { waterWeight: 280 } });
  });
  it('続けて変えた条件は、それぞれそのときの状態に重なり、読み直しのあとも残る', () => {
    const state = prepareTimer({ beans, brews: [brew(1, 1)], presets: [], gear }, beans[0]);
    const typed = editCondition(editCondition(state, 'waterWeight', 251), 'waterWeight', 252);
    const both = editCondition(typed, 'waterTemp', 90);
    expect(both).toMatchObject({ conditions: { beanWeight: 15, waterWeight: 252, waterTemp: 90 } });
    const edited = { ...beans[0], name: '新しい名前' };
    expect(restoreTimer({ beans: [edited, beans[1]], brews: [brew(1, 1)], presets: [], people, gear, session: null }, both)).toMatchObject({
      bean: edited, conditions: { waterWeight: 252, waterTemp: 90 },
    });
  });
  it('条件の書き換えは、用意の状態でだけ受け止める', () => {
    const running: TimerState = { status: 'running', presets: [], bean: beans[1], session, endedAt: null, saveFailed: false };
    expect(editCondition(running, 'waterWeight', 300)).toBe(running);
    const loading: TimerState = { status: 'loading' };
    expect(editCondition(loading, 'waterWeight', 300)).toBe(loading);
  });
  it('記録の条件を編集して戻ると、その値を読み直す', () => {
    const state = prepareTimer({ beans, brews: [brew(1, 1)], presets: [], gear }, beans[0]);
    expect(restoreTimer({ beans, brews: [brew(1, 1, { waterWeight: 300 })], presets: [], people, gear, session: null }, state)).toMatchObject({ conditions: { waterWeight: 300 } });
  });
  it('条件を書き換えていれば、もっと新しい抽出が加わっても（ほかの iPhone から届いたなど）書き換えを残す', () => {
    const state = prepareTimer({ beans, brews: [brew(1, 1)], presets: [], gear }, beans[0]);
    const added = { beans, brews: [brew(2, 1, { waterWeight: 300 }), brew(1, 1)], presets: [], people, gear, session: null };
    expect(restoreTimer(added, editCondition(state, 'grind', 30))).toMatchObject({ conditions: { ...state.conditions, grind: 30 } });
    expect(restoreTimer(added, state)).toMatchObject({ conditions: { waterWeight: 300 } });
  });
  it('選択した豆が削除されていたら、初期値の豆を選び直す。豆なしの選択はそのまま', () => {
    const state = prepareTimer({ beans, brews: [], presets: [], gear }, beans[1]);
    expect(restoreTimer({ beans: [beans[0]], brews: [], presets: [], people, gear, session: null }, state)).toMatchObject({ bean: beans[0] });
    expect(restoreTimer({ beans: [], brews: [], presets: [], people, gear, session: null }, state)).toMatchObject({ status: 'ready', bean: null });
    expect(restoreTimer({ beans, brews: [], presets: [], people, gear, session: null }, prepareTimer({ beans, brews: [], presets: [], gear }, null))).toMatchObject({ bean: null });
  });
  it('豆が 1 つもなかった用意に初めて豆が届くと、直近の抽出の豆を選ぶ。自分で選んだ豆なしと、条件を書き換えた用意の豆なしは変えない', () => {
    const arrived = { beans, brews: [brew(2, 1), brew(1, 2)], presets: [], people, gear, session: null };
    const empty = prepareTimer({ beans: [], brews: [], presets: [{ ...FIRST_PRESET, id: 1, selected: true }], gear }, null);
    expect(restoreTimer(arrived, empty)).toMatchObject({ bean: beans[0], conditions });
    expect(restoreTimer({ ...arrived, brews: [] }, empty)).toMatchObject({ bean: beans[1] });
    expect(restoreTimer(arrived, editCondition(empty, 'waterWeight', 300))).toMatchObject({ bean: null, conditions: { beanWeight: 10, waterWeight: 300 } });
    expect(restoreTimer(arrived, prepareTimer({ beans, brews: [], presets: [], gear }, null))).toMatchObject({ bean: null });
  });
  it('豆なしを選ぶと、豆なしの前回の条件と味わいを使う', () => {
    const brews = [brew(1, null, { waterWeight: 230, tastes: own(1, 0) }), brew(2, 1, { waterWeight: 300 })];
    const state = prepareTimer({ beans, brews, presets: [], gear }, null);
    expect(state.conditions.waterWeight).toBe(230);
    expect(previousBrew(state)?.id).toBe(1);
    expect(timerSuggestion(state)?.conditions.waterWeight).toBe(235);
  });
  it('計測状態を復元し、経過時間は実時刻の差になる', () => {
    const restored = restoreTimer({ beans, brews: [], presets: [], people, gear, session });
    expect(restored).toEqual({ status: 'running', presets: [], bean: beans[1], session, endedAt: null, saveFailed: false });
    expect(elapsedSeconds(session.startedAt, 12000)).toBe(11);
    expect(restoreTimer({ beans, brews: [], presets: [], people, gear, session }, { status: 'running', presets: [], bean: beans[1], session, endedAt: 11000, saveFailed: true })).toMatchObject({ endedAt: 11000, saveFailed: true });
  });
  it('豆なしの計測状態を復元する', () => {
    expect(restoreTimer({ beans, brews: [], presets: [], people, gear, session: { ...session, beanId: null } })).toMatchObject({ status: 'running', bean: null });
  });
  it('存在しない豆の計測状態は黙って別の豆にしない', () => {
    expect(() => restoreTimer({ beans: [], brews: [], presets: [], people, gear, session })).toThrow('豆が見つかりません');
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
    const state = prepareTimer({ beans, brews: history, presets: [], gear }, beans[0]);
    expect(timerSuggestion(state)).toBeNull();
    const tasted = prepareTimer({ ...state, brews: [brew(1, 1, { tastes: own(1, -1) })] }, beans[0], state);
    expect(timerSuggestion(tasted)).toMatchObject({ kind: 'adjust', changes: [{ basis: '前回は濃くて酸っぱかった', change: '豆量を 0.5 g 減らします', applied: true }] });
    const applied = applySuggestion(tasted);
    expect(applied.conditions.beanWeight).toBe(14.5);
    expect(applySuggestion(applied)).toBe(applied);
    expect(applySuggestion(editConditions(applied, { beanWeight: 16 })).conditions.beanWeight).toBe(16);
    const refreshed = prepareTimer({ beans, brews: tasted.brews, presets: [], gear }, beans[0], applied);
    expect(applySuggestion(refreshed)).toBe(refreshed);
    const notesEdited = { ...refreshed, brews: refreshed.brews.map((item) => ({ ...item, notes: 'メモを修正' })) };
    expect(applySuggestion(notesEdited)).toBe(notesEdited);
    expect(history[0].beanWeight).toBe(15);
  });
  it('いまの状態に当てはまる吹き出しを出す', () => {
    const snapshot = { beans, brews: [brew(1, 1, { tastes: own(0, 0) })], presets: [], gear };
    expect(timerTips({ status: 'loading' })).toEqual([]);
    expect(timerTips(prepareTimer({ beans: [], brews: [], presets: [], gear }, null))).toEqual(['start', 'number']);
    const first: Preset = { ...FIRST_PRESET, id: 1, selected: true };
    expect(timerTips(prepareTimer({ beans: [], brews: [], presets: [first], gear }, null))).toEqual(['start', 'follow', 'ownWay']);
    expect(timerTips(prepareTimer({ beans: [], brews: [], presets: [{ ...first, selected: false }], gear }, null))).toEqual(['start', 'number']);
    expect(timerTips(prepareTimer({ beans, brews: [brew(1, 1)], presets: [first], gear }, beans[0]))).toEqual(['start']);
    expect(timerTips(prepareTimer({ beans: [], brews: [brew(1, null)], presets: [], gear }, null))).toEqual(['start', 'number']);
    expect(timerTips(prepareTimer(snapshot, beans[0]))).toEqual(['start', 'number']);
    const suggested = prepareTimer({ ...snapshot, brews: [brew(1, 1, { tastes: own(1, 0) })] }, beans[0]);
    expect(timerTips(suggested)).toEqual(['start', 'apply']);
    expect(timerTips(applySuggestion(suggested))).toEqual(['start', 'number']);
    const running = (now: TimerSession, endedAt: number | null = null): TimerState => ({ status: 'running', presets: [], bean: beans[1], session: now, endedAt, saveFailed: false });
    expect(timerTips(running(session))).toEqual(['pourEnd']);
    expect(timerTips(running(advanceSession(session, 21000)))).toEqual(['pourStart', 'finish']);
    expect(timerTips(running(advanceSession(advanceSession(session, 21000), 41000)))).toEqual(['pourEnd']);
    expect(timerTips(running(session, 21000))).toEqual([]);
    expect(timerTips({ status: 'finished', beans, brews: [], presets: [], bean: beans[1], brew: brew(5, 2), people, session })).toEqual(['review']);
  });
  it('味わいの画面では、豆が 1 つもない豆なしの一杯に使った豆を、プリセットを選ばずに淹れた一杯にプリセットに残すことを教える', () => {
    const preset = { name: 'いつもの', country: null, pours: [] };
    const finished: FinishedState = { status: 'finished', beans: [], brews: [], presets: [], bean: null, brew: brew(5, null), people, session: { ...session, beanId: null } };
    expect(tasteTips(finished, brew(5, null))).toEqual(['bean', 'savePreset']);
    expect(tasteTips({ ...finished, session: { ...finished.session, preset } }, brew(5, null))).toEqual(['bean']);
    expect(tasteTips({ ...finished, beans }, brew(5, null))).toEqual(['savePreset']);
    expect(tasteTips({ ...finished, beans, session: { ...session, preset } }, brew(5, 2))).toEqual([]);
  });
  it('豆も記録もない人は何も知らず、ほかの人は、最初の一杯までのことと、使ったことのある機能を知っている', () => {
    const empty = { beans: [], brews: [], people, presets: [], gear, session: null };
    expect(knownTips(empty)).toEqual([]);
    const known = knownTips({ ...empty, beans });
    expect(known).toEqual(expect.arrayContaining(['number', 'finish', 'record']));
    for (const id of ['photo', 'people', 'invite', 'savePreset', 'preset', 'filter'] as const) expect(known).not.toContain(id);
    expect(knownTips({ ...empty, brews: [brew(1, null)], people: [...people, { id: 2, name: 'はるか', counts: [] }] })).toEqual(expect.arrayContaining(['number', 'people', 'invite']));
  });
  it('両軸 0 の提案には反映操作がない', () => {
    const state = prepareTimer({ beans, brews: [brew(1, 1, { tastes: own(0, 0) })], presets: [], gear }, beans[0]);
    expect(timerSuggestion(state)?.kind).toBe('keep');
    expect(applySuggestion(state)).toBe(state);
  });
  it('終了後の状態は、保存した抽出が残っていれば読み直しで保ち（豆・抽出・人と、選び直すための豆の一覧は今の内容にする）、消えていれば用意に戻る', () => {
    const finished: TimerState = { status: 'finished', beans, brews: [brew(5, 2)], presets: [], bean: beans[1], brew: brew(5, 2), people: [], session };
    const renamed = { ...beans[1], name: '新しい名前' };
    const tasted = brew(5, 2, { notes: '記録の画面で書いた' });
    expect(restoreTimer({ beans: [beans[0], renamed], brews: [tasted], presets: [], people, gear, session: null }, finished)).toEqual({ ...finished, beans: [beans[0], renamed], brews: [tasted], bean: renamed, brew: tasted, people });
    expect(restoreTimer({ beans: [beans[0]], brews: [brew(5, null)], presets: [], people, gear, session: null }, finished)).toEqual({ ...finished, beans: [beans[0]], brews: [brew(5, null)], bean: null, brew: brew(5, null), people });
    expect(restoreTimer({ beans, brews: [brew(1, 1)], presets: [], people, gear, session: null }, finished)).toMatchObject({ status: 'ready', bean: beans[0] });
  });
  it('計測をやめると、豆と条件が開始する前のままになる', () => {
    const measured = { ...session, waterWeight: 260, grind: 12 };
    expect(abandonedTimer({ beans, brews: [brew(1, 2)], presets: [], gear }, { status: 'running', presets: [], bean: beans[1], session: measured, endedAt: null, saveFailed: false })).toMatchObject({
      status: 'ready', bean: beans[1], conditions: { beanWeight: 15, waterWeight: 260, grind: 12, waterTemp: null },
    });
  });
  it('豆を選ぶ面で登録した豆は、登録する前の一覧を読み直したあとでも選ばれる。同じ豆と、計測中は何も変えない', () => {
    const added = bean(3);
    const refreshed = restoreTimer({ beans, brews: [brew(1, 1)], presets: [], people, gear, session: null }, prepareTimer({ beans, brews: [brew(1, 1)], presets: [], gear }, beans[0]));
    expect(chooseBean(refreshed, added, [added, ...beans])).toMatchObject({ status: 'ready', bean: added, beans: [added, ...beans], conditions: { waterWeight: 250 } });
    expect(chooseBean(refreshed, beans[0], beans)).toBe(refreshed);
    const running: TimerState = { status: 'running', presets: [], bean: beans[1], session, endedAt: null, saveFailed: false };
    expect(chooseBean(running, added, [added, ...beans])).toBe(running);
  });
  it('抽出の確定で豆を選び直すと、保存するまで抽出は変えず、登録した豆を含む一覧だけを替える', () => {
    const added = bean(3);
    const finished: FinishedState = { status: 'finished', beans, brews: [brew(5, 2)], presets: [], bean: beans[1], brew: brew(5, 2), people, session };
    expect(chooseBean(finished, added, [added, ...beans])).toEqual({ ...finished, beans: [added, ...beans] });
  });
  it('丸を飛ばすのは、用意がその一杯を前回とし、自分の味わいがあるときだけ', () => {
    const tasted = brew(5, 2, { tastes: own(1, 0) });
    const page: FinishedState = { status: 'finished', beans, brews: [], presets: [], bean: beans[1], brew: brew(5, 2), people, session };
    expect(flightTaste(prepareTimer({ beans, brews: [tasted], presets: [], gear }, beans[1]), page)).toEqual({ strength: 1, bias: 0 });
    expect(flightTaste(prepareTimer({ beans, brews: [tasted], presets: [], gear }, beans[0]), page)).toBeNull();
    expect(flightTaste(prepareTimer({ beans, brews: [brew(5, 2)], presets: [], gear }, beans[1]), page)).toBeNull();
    expect(flightTaste(page, page)).toBeNull();
  });
  it('保存済みの計測は開始時刻で識別する（保存のあとに豆が消えて豆なしになっていても）', () => {
    expect(savedSessionBrew([brew(2, 2)], session)).toBeUndefined();
    expect(savedSessionBrew([brew(1, 2)], session)?.id).toBe(1);
    expect(savedSessionBrew([brew(1, null)], session)?.id).toBe(1);
  });
});

describe('プリセット', () => {
  const pours = [{ start: 0, end: 15, water: 60 }, { start: 45, end: 60, water: 150 }, { start: 90, end: 105, water: 250 }];
  const preset = (id: number, over: Partial<Preset> = {}): Preset => ({ id, name: `プリセット ${id}`, country: 'kenya', beanWeight: 20, waterWeight: 250, grind: 30, waterTemp: 85, pours, selected: false, ...over });
  const presets = [preset(2, { waterWeight: 180, grind: null, pours: [] }), preset(1)];
  const brews = [brew(1, 1, { tastes: own(1, -1), waterWeight: 300, grind: 10 })];
  const ready = (data: Partial<Parameters<typeof prepareTimer>[0]> = {}, chosen: Bean | null = beans[0]) => prepareTimer({ beans, brews, presets, gear, ...data }, chosen);
  const choose = (state: TimerState, id: number | null) => {
    const next = choosePreset(state, id);
    if (next.status !== 'ready') throw new Error('準備の状態になりません');
    return next;
  };
  const picked = (state: ReadyState) => state.presets.filter(({ selected }) => selected).map(({ id }) => id);

  it('選び続けている予定を基準にする。反映してもプリセットは変わらず、同じものを選ぶと元に戻る', () => {
    const selected = preset(1, { selected: true });
    const state = ready({ presets: [selected], brews: [brew(1, 1, { tastes: own(0, 1) })] });
    expect(timerSuggestion(state)?.pourMoves).toEqual([{ name: '1 投目', direction: 'up', amount: '65 g' }]);
    const applied = applySuggestion(state);
    expect(plannedPours(applied).map((p) => p.water)).toEqual([65, 155, 250]);
    expect(selected.pours).toEqual(pours);
    const running = startSession(applied, 0);
    expect(running.preset?.pours).toEqual(pours);
    expect(sessionPlan(running)).toEqual(plannedPours(applied));
    expect(completedBrew(running, 10_000).pours).toEqual([{ start: 0, end: 10, water: 65 }]);
    const reread = (presets: Preset[]) => prepareTimer({ ...applied, presets }, applied.bean, applied);
    expect(plannedPours(reread([{ ...selected, name: '新しい名前' }]))).toEqual(plannedPours(applied));
    expect(plannedPours(reread([{ ...selected, pours: pours.slice(0, 2) }]))).toEqual(pours.slice(0, 2));
    expect(plannedPours(reread([]))).toEqual([]);
    expect(plannedPours(choose(applied, 1))).toEqual(pours);
    expect(plannedPours(choose(applied, null))).toEqual([]);
  });
  it('丸めで最後の累計が総湯量と一致しても、元のプリセットが不完全なら注湯を提案しない', () => {
    const selected = preset(1, { selected: true, pours: [{ start: 0, end: 100, water: 249 }] });
    const latest = brew(1, 1, { waterWeight: 200, tastes: own(1, 0), pours: [{ start: 0, end: 100, water: 200 }] });
    const state = ready({ presets: [selected], brews: [latest] });
    expect(plannedPours(state)).toEqual([{ start: 0, end: 100, water: 200 }]);
    expect(state.suggestion?.kind).toBe('adjust');
    expect(state.suggestion?.plan).toBeUndefined();
    expect(applySuggestion(state).suggestedPours).toBeUndefined();
  });
  it('選択中の 4:6 を前回の 192 g に合わせても、前 2 投の中で調整する', () => {
    const five = [50, 100, 150, 200, 250].map((water, i) => ({ start: i * 45, end: i * 45 + 20, water }));
    const state = ready({ presets: [preset(1, { selected: true, pours: five })], brews: [brew(1, 1, { waterWeight: 192, tastes: own(0, 1) })] });
    expect(plannedPours(state).map((p) => p.water)).toEqual([38, 77, 115, 154, 192]);
    expect(plannedPours(applySuggestion(state)).map((p) => p.water)).toEqual([43, 77, 115, 154, 192]);
  });
  it('選ぶと、条件がプリセットの値になり、出ていた提案は済んだことになる。未入力の数字はいまの値を残す', () => {
    const state = ready();
    expect(timerSuggestion(state)).not.toBeNull();
    const first = choose(state, 1);
    expect(picked(first)).toEqual([1]);
    expect(first.conditions).toEqual({ beanWeight: 20, waterWeight: 250, grind: 30, waterTemp: 85 });
    expect(timerSuggestion(first)).toBeNull();
    expect(applySuggestion(first)).toBe(first);
    expect(timerTips(first)).toEqual(['start']);
    const second = choose(first, 2);
    expect(picked(second)).toEqual([2]);
    expect(second.conditions).toEqual({ beanWeight: 20, waterWeight: 180, grind: 30, waterTemp: 85 });
    expect(timerSuggestion(second)).toBeNull();
  });
  it('条件を変えてから同じプリセットを選び直すと、プリセットの値に戻る', () => {
    const edited = editCondition(choose(ready(), 1), 'waterWeight', 300);
    expect(choose(edited, 1).conditions.waterWeight).toBe(250);
  });
  it('外すと、予定が消え、条件と提案は選んだ豆の前回の抽出に戻る。もともと選んでいなければ、書き換えた条件を残す', () => {
    const none = choose(choose(ready(), 1), null);
    expect(picked(none)).toEqual([]);
    expect(none.conditions).toMatchObject({ beanWeight: 15, waterWeight: 300, grind: 10 });
    expect(plannedPours(none)).toEqual([]);
    expect(timerSuggestion(none)).not.toBeNull();
    const edited = editCondition(ready(), 'waterWeight', 280);
    expect(choosePreset(edited, null)).toBe(edited);
    const running: TimerState = { status: 'running', presets: [], bean: beans[1], session, endedAt: null, saveFailed: false };
    expect(choosePreset(running, 1)).toBe(running);
  });
  it('次の一杯は、選んだまま、条件は豆の前回の抽出から始まり、提案も出る。初めての豆ならプリセットの条件から始まる', () => {
    const chosen = [presets[0], preset(1, { selected: true })];
    const next = restoreTimer({ beans, brews, presets: chosen, people, gear, session: null });
    if (next.status !== 'ready') throw new Error('準備の状態になりません');
    expect(next.conditions).toMatchObject({ waterWeight: 300, grind: 10 });
    expect(timerSuggestion(next)).not.toBeNull();
    expect(plannedPours(next).map(({ water }) => water)).toEqual([70, 180, 300]);
    expect(chooseBean(next, beans[1], beans)).toMatchObject({ conditions: { beanWeight: 20, waterWeight: 250, grind: 30, waterTemp: 85 } });
  });
  it('予定は湯量に合わせて変わり、戻すと元の値になる。条件を変えても、プリセットは変わらない', () => {
    const chosen = choose(ready(), 1);
    const more = editConditions(chosen, { waterWeight: 300 });
    expect(plannedPours(more).map(({ water }) => water)).toEqual([70, 180, 300]);
    expect(plannedPours(editConditions(more, { waterWeight: 250 }))).toEqual(pours);
    expect(more.presets[1]).toEqual(preset(1, { selected: true }));
    expect(plannedPours(choose(chosen, 2))).toEqual([]);
  });
  it('直しても消しても、読み直したあとの用意の条件は変わらず、提案も戻らない', () => {
    const edited = editCondition(choose(ready(), 1), 'waterTemp', 80);
    const reread = (rows: Preset[]) => restoreTimer({ beans, brews, presets: rows, people, gear, session: null }, edited);
    const fixed = reread([presets[0], preset(1, { selected: true, name: '直した', grind: 5, pours: pours.slice(0, 2) })]);
    if (fixed.status !== 'ready') throw new Error('準備の状態になりません');
    expect(fixed.conditions).toEqual({ beanWeight: 20, waterWeight: 250, grind: 30, waterTemp: 80 });
    expect(plannedPours(fixed)).toEqual(pours.slice(0, 2));
    expect(timerSuggestion(fixed)).toBeNull();
    const removed = reread([presets[0]]);
    expect(removed).toMatchObject({ conditions: { grind: 30, waterTemp: 80 }, presets: [presets[0]] });
    // 初めての豆で、条件がプリセットから決まっていたときも同じ
    const first = ready({ presets: [preset(1, { selected: true })] }, beans[1]);
    expect(first.conditions.grind).toBe(30);
    expect(restoreTimer({ beans, brews, presets: [], people, gear, session: null }, first)).toMatchObject({ conditions: { grind: 30 } });
  });
  it('開始すると、名前と生産国と、そのときの湯量に合わせた予定が計測に写る。選んでいなければ null', () => {
    const state = editConditions(choose(ready(), 1), { waterWeight: 300 });
    expect(startSession(state, 5000)).toEqual({
      beanId: 1, startedAt: 5000, beanWeight: 20, waterWeight: 300, grind: 30, waterTemp: 85, pours: [FIRST_POUR],
      preset: { name: 'プリセット 1', country: 'kenya', pours: pours.map((pour, index) => ({ ...pour, water: [70, 180, 300][index] })) },
    });
    expect(startSession(ready(), 5000).preset).toBeNull();
  });
  it('目安は、注いでいる投目の注ぎ終わりで、注ぎ終えると次の投目の注ぎ始めに移る。用意では 1 投目の注ぎ終わり。予定がないか使い切れば、なくなる', () => {
    const state = choose(ready(), 1);
    const plan = plannedPours(state);
    const steps = [18_000, 46_000, 63_000, 92_000, 110_000, 130_000].reduce((all, at) => [...all, advanceSession(all.at(-1) ?? startSession(state, 0), at)], [startSession(state, 0)]);
    expect(pourTarget(null, plan)).toEqual({ phase: 'end', time: 15, water: 60, spoken: '15 秒、累計 60 グラムまで' });
    expect(steps.map(({ pours }) => pourTarget(pours, plan)).map((target) => target && [target.phase, target.time, target.water]))
      .toEqual([['end', 15, 60], ['start', 45, 150], ['end', 60, 150], ['start', 90, 250], ['end', 105, 250], null, null]);
    expect(pourTarget([FIRST_POUR], [])).toBeNull();
  });
  it('予定の値が欠けていれば、目安もわかる値だけにする', () => {
    expect(pourTarget(null, [{ start: 0, end: null, water: 60 }])).toEqual({ phase: 'end', time: null, water: 60, spoken: '累計 60 グラムまで' });
    expect(pourTarget(null, [{ start: 0, end: 20, water: null }])).toEqual({ phase: 'end', time: 20, water: null, spoken: '20 秒' });
    expect(pourTarget(null, [{ start: 0, end: null, water: null }])).toBeNull();
  });
  it('予定どおりに注ぐと、注ぎ終えるたびに累計湯量が入り、終了した抽出はそのまま保存できる値になる', () => {
    const start = startSession(choose(ready(), 1), 0);
    const pressed = [18_000, 46_000, 63_000, 92_000].reduce(advanceSession, start);
    expect(pressed.pours).toEqual([{ start: 0, end: 20, water: 60 }, { start: 45, end: 65, water: 150 }, { start: 90, end: null, water: null }]);
    expect(completedBrew(pressed, 110_000)).toEqual({
      beanId: 1, startedAt: 0, beanWeight: 20, waterWeight: 250, grind: 30, waterTemp: 85, durationSec: 110, notes: '',
      pours: [{ start: 0, end: 20, water: 60 }, { start: 45, end: 65, water: 150 }, { start: 90, end: 110, water: 250 }],
    });
  });
});

describe('提案の見せ方と反映', () => {
  const read = (brews: Brew[], previous?: ReadyState): ReadyState => {
    const state = restoreTimer({ beans, brews, presets: [], people, gear, session: null }, previous);
    if (state.status !== 'ready') throw new Error('準備の状態になりません');
    return state;
  };
  const ready = (tastes: Brew['tastes'], extra: Partial<Brew> = {}) => read([brew(1, 1, { tastes, grind: 10, waterTemp: 92, ...extra })]);
  const pours = [50, 100, 150, 200, 250].map((water, i) => ({ start: i * 45, end: i * 45 + 20, water }));
  const shown = (state: ReadyState) => {
    const suggestion = timerSuggestion(state);
    return { deltas: suggestion?.deltas ?? {}, spoken: suggestion?.spoken ?? '' };
  };

  it('豆量も、反映したあとの値と両軸の根拠を示す', () => {
    expect(shown(ready(own(1, -1)))).toEqual({
      deltas: { beanWeight: { direction: 'down', amount: 14.5, look: 'pending' } },
      spoken: '豆量を 14.5 g に下げる、前回は濃くて酸っぱかった',
    });
  });
  it('動きと読み上げは、いまの値から反映したあとの値へ向き、同じ値と未入力の項目には出さない', () => {
    const state = ready(own(0, -1));
    const waterTemp = (value: number | null) => shown(editConditions(state, { waterTemp: value }));
    expect(waterTemp(95)).toMatchObject({ deltas: { waterTemp: { direction: 'down', amount: 91, look: 'pending' } }, spoken: '挽き目を 9 クリック に下げる、湯温を 91 ℃ に下げる、前回は酸っぱかった' });
    expect(waterTemp(90)).toMatchObject({ deltas: { waterTemp: { direction: 'up', amount: 91, look: 'pending' } } });
    for (const value of [91, null]) {
      expect(waterTemp(value)).toEqual({ deltas: { grind: { direction: 'down', amount: 9, look: 'pending' } }, spoken: '挽き目を 9 クリック に下げる、前回は酸っぱかった' });
    }
    expect(shown(editConditions(state, { grind: 9, waterTemp: 91 }))).toEqual({ deltas: {}, spoken: '' });
  });
  it('注湯だけの変更も予告して一度で反映する。豆を替えれば予定は引き継がない', () => {
    const state = ready(own(1, 0), { pours });
    expect(plannedPours(state)).toEqual([]);
    expect(timerTips(state)).toContain('apply');
    expect(shown(state)).toEqual({ deltas: {}, spoken: '注ぎ終わりを 3 分 0 秒 に早めます、前回は濃かった' });
    expect(timerSuggestion(state)?.pourMoves).toEqual([{ name: '注ぎ終わり', direction: 'down', amount: '3:00' }]);
    const applied = applySuggestion(state);
    expect(plannedPours(applied).at(-1)).toEqual({ start: 160, end: 180, water: 250 });
    expect(applySuggestion(applied)).toBe(applied);
    expect(timerTips(applied)).not.toContain('apply');
    expect(chooseBean(applied, beans[1], beans)).toMatchObject({ suggestedPours: undefined });
    expect(pours.at(-1)?.end).toBe(200);
  });
  it('用意の間に同期で届いた記録が前回の抽出になれば、手で直した条件は残し、反映した予定を外して、届いた記録から提案し直す', () => {
    const applied = editConditions(applySuggestion(ready(own(1, 0), { pours })), { waterTemp: 88 });
    expect(plannedPours(applied)).not.toEqual([]);
    // 評価が前回と同じでも、別の一杯なら提案し直す。
    for (const [tastes, basis] of [[own(1, 0), '前回は濃かった'], [own(0, 1), '前回は苦かった'], [[], undefined]] as const) {
      const state = read([brew(2, 1, { tastes: [...tastes], grind: 20, waterTemp: 80 }), ...applied.brews], applied);
      expect(state.conditions).toEqual({ beanWeight: 15, waterWeight: 250, grind: 10, waterTemp: 88 });
      expect(plannedPours(state)).toEqual([]);
      expect(state.suggestion?.changes[0].basis).toBe(basis);
    }
    // ほかの豆の記録では、前回の抽出が変わらない。
    const other = read([brew(2, 2, { tastes: own(0, 1) }), ...applied.brews], applied);
    expect(other.conditions).toEqual(applied.conditions);
    expect(plannedPours(other)).toEqual(plannedPours(applied));
    expect(timerSuggestion(other)).toBeNull();
  });
  it('用意の間に同期で前回の抽出の評価が変われば、手で直した条件は残し、反映した予定を外して提案し直す', () => {
    const applied = editConditions(applySuggestion(ready(own(1, 0), { pours })), { waterTemp: 88 });
    const rated = read([{ ...applied.brews[0], tastes: own(0, 1) }], applied);
    expect(rated.conditions).toEqual(applied.conditions);
    expect(plannedPours(rated)).toEqual([]);
    expect(rated.suggestion?.changes[0].basis).toBe('前回は苦かった');
  });
  it('1 投の短縮を反映したら、注いでいる間は終了予定を参照でき、実績には押した時刻と予定の累計湯量が入る', () => {
    const state = ready(own(1, 0), { beanWeight: 12, waterWeight: 192, waterTemp: 90, grind: null, pours: [{ start: 0, end: 100, water: 192 }] });
    const running = startSession(applySuggestion(state), 0);
    expect(sessionPlan(running)).toEqual([{ start: 0, end: 90, water: 192 }]);
    expect(running.pours).toEqual([FIRST_POUR]);
    expect(advanceSession(running, 95_000).pours).toEqual([{ start: 0, end: 95, water: 192 }]);
  });
  it('反映した予定で淹れて評価すると、その一杯と前の一杯の比較から次を提案する', () => {
    const applied = applySuggestion(ready(own(0, 1), { pours }));
    const plan = plannedPours(applied);
    const start = startSession(applied, 1_000_000);
    const times = plan.flatMap(({ start: from, end }) => [from, end ?? from]).slice(1, -1);
    const pressed = times.reduce((all, at) => advanceSession(all, start.startedAt + at * 1000), start);
    const second = { ...brew(2, 1), ...completedBrew(pressed, start.startedAt + 220_000), tastes: own(0, 1) };
    expect(second).toMatchObject({ grind: 11, waterTemp: 92, pours: plan });
    const next = (brews: Brew[]) => timerSuggestion(read(brews))?.spoken;
    expect(next([second, ...applied.brews])).toBe('1 投目を 55 g に増やし、2 投目を減らします、前回は苦かった');
    expect(next([second])).toBe('挽き目を 12 クリック に上げる、注ぎ終わりを 4 分 0 秒 に遅らせます、前回は苦かった');
  });
  it('豆量と配分を一度に反映し、手で変えた湯量に予告も予定も合わせる。4:6 の比率を守る', () => {
    const state = ready(own(-1, 1), { pours });
    for (const waterWeight of [15, null]) {
      const invalid = editConditions(state, { waterWeight });
      expect(applySuggestion(invalid)).toBe(invalid);
    }
    const edited = editConditions(state, { waterWeight: 192, waterTemp: 86 });
    expect(shown(edited)).toEqual({
      deltas: { beanWeight: { direction: 'up', amount: 15.5, look: 'pending' } },
      spoken: '豆量を 15.5 g に上げる、1 投目を 42 g に増やし、2 投目を減らします、前回は薄くて苦かった',
    });
    const applied = applySuggestion(edited);
    expect(applied.conditions).toMatchObject({ beanWeight: 15.5, waterWeight: 192, waterTemp: 86 });
    expect(plannedPours(applied).map((p) => p.water)).toEqual([42, 77, 115, 154, 192]);
    expect(plannedPours(editConditions(applied, { waterWeight: 250 })).map((p) => p.water)).toEqual([55, 100, 150, 200, 250]);
    expect(plannedPours(editConditions(applied, { waterWeight: null }))).toEqual([]);
  });
  it('総湯量だけの変更に、時間や配分を変える予告を付けない', () => {
    const state = ready(own(1, 0), { beanWeight: 40, waterWeight: 100, grind: null, waterTemp: null, pours: [{ start: 0, end: 10, water: 100 }] });
    expect(timerSuggestion(state)).toMatchObject({ pourMoves: [], spoken: '湯量を 105 g に上げる、前回は濃かった' });
    expect(plannedPours(applySuggestion(state))).toEqual([{ start: 0, end: 10, water: 105 }]);
    for (const waterWeight of [105, null]) {
      const edited = editConditions(state, { waterWeight });
      expect(applySuggestion(edited)).toBe(edited);
    }
  });
  it('反映で変わるのは、変わったあとの値を出している項目だけで、手で書き換えた項目と未入力に戻した項目は変えない', () => {
    const edited = editConditions(ready(own(0, -1)), { beanWeight: 18, waterWeight: 280, waterTemp: null });
    const applied = applySuggestion(edited);
    expect(applied.conditions).toEqual({ beanWeight: 18, waterWeight: 280, grind: 9, waterTemp: null });
    expect(shown(applied)).toEqual({ deltas: {}, spoken: '' });
    expect(shown(editConditions(applied, { grind: 12 }))).toEqual({ deltas: {}, spoken: '' });
  });
  it('すべての項目が提案と同じ値なら、反映しても何も変わらない', () => {
    const same = editConditions(ready(own(0, -1)), { grind: 9, waterTemp: 91 });
    expect(applySuggestion(same)).toBe(same);
  });
  it('未入力なら手元で合わせる量だけ示す。反映の対象にはしない', () => {
    const manual = ready(own(0, -1), { grind: null, waterTemp: null });
    const grind = { direction: 'down', amount: 1, look: 'manual' };
    expect(shown(manual)).toEqual({ deltas: { grind }, spoken: '挽き目を 1 クリック細かくしてください、前回は酸っぱかった' });
    expect(shown(editConditions(manual, { grind: 5 })).deltas).toMatchObject({ grind });
    expect(applySuggestion(manual)).toBe(manual);
  });
  it('続けるときは動きがなく、読み上げで続けることを伝える', () => {
    expect(shown(ready(own(0, 0)))).toEqual({ deltas: {}, spoken: 'この条件を続けます、前回はちょうどよかった' });
  });
});

describe('持っていない道具', () => {
  const none = { grinder: false, thermometer: false };
  const pours = [{ start: 0, end: 15, water: 60 }, { start: 45, end: 60, water: 150 }];
  const preset: Preset = { id: 1, name: 'いつもの', country: null, beanWeight: 20, waterWeight: 250, grind: 30, waterTemp: 85, pours, selected: true };
  const tasted = (strength: number, bias: number, extra: Partial<Brew> = {}) => [brew(1, 1, { tastes: own(strength, bias), grind: 10, waterTemp: 92, ...extra })];
  const moved = (state: ReadyState) => Object.keys(timerSuggestion(state)?.deltas ?? {});

  it('持っていない道具の値を変える案は、値があっても出さず、ほかの項目の案は出す。もとの値は残る', () => {
    for (const [strength, bias] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const state = prepareTimer({ beans, brews: tasted(strength, bias, { pours: [{ start: 0, end: 20, water: 100 }, { start: 40, end: 100, water: 250 }] }), presets: [], gear: none }, beans[0]);
      expect(moved(state)).not.toContain('grind');
      expect(moved(state)).not.toContain('waterTemp');
      expect(timerSuggestion(state)?.applicable).toBe(true);
      expect(timerSuggestion(state)?.spoken).not.toMatch(/挽き目|湯温/);
      expect(applySuggestion(state).conditions).toMatchObject({ grind: 10, waterTemp: 92 });
    }
    expect(moved(prepareTimer({ beans, brews: tasted(0, -1), presets: [], gear }, beans[0]))).toEqual(['grind', 'waterTemp']);
  });
  it('ミルがなければ、挽き目を手で変えるように勧めない', () => {
    const brews = tasted(0, -1, { beanWeight: null, waterWeight: null, grind: null, waterTemp: null });
    expect(moved(prepareTimer({ beans, brews, presets: [], gear }, beans[0]))).toEqual(['grind']);
    expect(timerSuggestion(prepareTimer({ beans, brews, presets: [], gear: none }, beans[0]))).toBeNull();
  });
  it('プリセットを選んでも、持っていない道具の値は条件に写さない', () => {
    const state = prepareTimer({ beans, brews: [], presets: [{ ...preset, selected: false }], gear: none }, null);
    const chosen = choosePreset(state, 1);
    expect(chosen).toMatchObject({ conditions: { beanWeight: 20, waterWeight: 250, grind: null, waterTemp: null }, presets: [preset] });
  });
  it('最初のページで答えると、入れたプリセットの値が条件になる。温度計がなければ、湯温は条件に入らず、欄も出ない', () => {
    const asking = prepareTimer({ beans: [], brews: [], presets: [], gear: none }, null);
    const presets: Preset[] = [{ ...FIRST_PRESET, id: 1, selected: true }];
    const fieldsOf = (state: ReadyState) => shownFields(state.conditions, state.gear, []).map(({ field }) => field);
    const without = prepareTimer({ beans: [], brews: [], presets, gear: none }, null, asking);
    expect(without.conditions).toEqual({ beanWeight: 10, waterWeight: 160, grind: null, waterTemp: null });
    expect(fieldsOf(without)).toEqual(['beanWeight', 'waterWeight']);
    expect(plannedPours(without)).toEqual(FIRST_PRESET.pours);
    const owned = prepareTimer({ beans: [], brews: [], presets, gear: { grinder: false, thermometer: true } }, null, without);
    expect(owned.conditions.waterTemp).toBe(90);
    expect(fieldsOf(owned)).toEqual(['beanWeight', 'waterWeight', 'waterTemp']);
  });
  it('道具を替えると、書き換えた条件は残り、書き換えていない条件は初期値から作り直す', () => {
    const data = { beans, brews: [], presets: [preset] };
    const state = editCondition(prepareTimer({ ...data, gear: none }, null), 'waterWeight', 300) as ReadyState;
    expect(state.conditions).toEqual({ beanWeight: 20, waterWeight: 300, grind: null, waterTemp: null });
    const owned = prepareTimer({ ...data, gear }, null, state);
    expect(owned.conditions).toEqual({ beanWeight: 20, waterWeight: 300, grind: 30, waterTemp: 85 });
    const edited = editCondition(owned, 'grind', 25) as ReadyState;
    expect(prepareTimer({ ...data, gear: none }, null, edited).conditions).toEqual({ beanWeight: 20, waterWeight: 300, grind: 25, waterTemp: null });
  });
  it('道具を替えても、済んだ提案は戻らず、反映した予定は残る。まだ反映していなければ、いまの道具で提案し直す', () => {
    const brews = tasted(1, 0, { pours: [50, 100, 150, 200, 250].map((water, i) => ({ start: i * 45, end: i * 45 + 20, water })) });
    const applied = applySuggestion(prepareTimer({ beans, brews, presets: [], gear: none }, beans[0]));
    expect(plannedPours(applied)).not.toEqual([]);
    const owned = prepareTimer({ beans, brews, presets: [], gear }, beans[0], applied);
    expect(timerSuggestion(owned)).toBeNull();
    expect(plannedPours(owned)).toEqual(plannedPours(applied));
    const sour = { beans, brews: tasted(0, -1), presets: [] };
    expect(moved(prepareTimer({ ...sour, gear }, beans[0], prepareTimer({ ...sour, gear: none }, beans[0])))).toContain('grind');
  });
});
