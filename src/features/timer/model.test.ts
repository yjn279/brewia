import { ALL_GEAR as gear } from '@/domain/gear';
import { SELF_ID } from '@/domain/people';
import type { Bean, Brew, BrewConditions, Person, Preset, TimerSession } from '@/domain/types';
import { FIRST_POUR } from '@/logic/pours';
import { elapsedSeconds } from '@/logic/timer';
import { abandonedTimer, advanceSession, applySuggestion, chooseBean, choosePreset, completedBrew, editCondition, finishedTimer, flightTaste, plannedPours, prepareTimer, previousBrew, restoreTimer, savedSessionBrew, sessionPlan, startSession, suggestionOf, timerSuggestion, timerTips, knownTips, type FinishedState, type ReadyState, type TimerState } from './model';

const bean = (id: number): Bean => ({ id, name: `豆 ${id}`, roaster: '焙煎所', country: null, region: '', farm: '', variety: '', process: null, roast: null, priceJpy: null, notes: '', createdAt: id, updatedAt: id });
const beans = [bean(1), bean(2)];
const conditions = { beanWeight: 15, waterWeight: 250, grind: null, waterTemp: null };
const brew = (id: number, beanId: number | null, extra: Partial<Brew> = {}): Brew => ({ ...conditions, id, beanId, startedAt: id * 1000, durationSec: 150, pours: [], notes: '', tastes: [], invites: [], ...extra });
const own = (strength: number, bias: number) => [{ personId: SELF_ID, taste: { strength, bias }, notes: '' }];
const people: Person[] = [{ id: SELF_ID, name: 'ゆう', counts: [] }];
const session: TimerSession = { ...conditions, beanId: 2, startedAt: 1000, pours: [FIRST_POUR], preset: null };

const editConditions = (state: ReadyState, change: Partial<BrewConditions>): ReadyState => ({ ...state, conditions: { ...state.conditions, ...change } });

describe('タイマー画面の状態', () => {
  it('豆も記録もなければ、豆なし・条件はすべて空欄で始められる', () => {
    expect(restoreTimer({ beans: [], brews: [], presets: [], people, session: null }, { status: 'loading' })).toMatchObject({
      status: 'ready', bean: null, conditions: { beanWeight: null, waterWeight: null, grind: null, waterTemp: null },
    });
  });
  it('道具の答えが変わると、同じ用意のまま、提案が新しい答えになる', () => {
    const grinderless = { grinder: false, thermometer: true };
    const tasted = prepareTimer({ beans, brews: [brew(1, 1, { grind: 20, waterTemp: 90, tastes: own(0, -1) })], presets: [] }, beans[0]);
    expect(timerSuggestion(tasted, gear)?.deltas.grind).toBeDefined();
    expect(timerSuggestion(tasted, grinderless)?.deltas.grind).toBeUndefined();
    expect(timerSuggestion(tasted, gear)?.deltas.grind).toBeDefined();
  });
  it('反映して済んだ提案は、道具の答えが変わっても、読み直しても、済んだまま', () => {
    const brews = [brew(1, 1, { tastes: own(1, -1) })];
    const applied = applySuggestion(prepareTimer({ beans, brews, presets: [] }, beans[0]), gear);
    const none = { grinder: false, thermometer: false };
    expect(timerSuggestion(applied, none)).toBeNull();
    expect(timerSuggestion(prepareTimer({ beans, brews, presets: [] }, beans[0], applied), none)).toBeNull();
  });
  it('起動時は直近の抽出の豆（豆なしを含む）、抽出がなければ最も新しく登録した豆を選ぶ', () => {
    expect(restoreTimer({ beans, brews: [], presets: [], people, session: null })).toMatchObject({ status: 'ready', bean: beans[1], conditions: { beanWeight: null, waterWeight: null } });
    expect(restoreTimer({ beans, brews: [brew(2, 1), brew(1, 2)], presets: [], people, session: null })).toMatchObject({ status: 'ready', bean: beans[0] });
    expect(restoreTimer({ beans, brews: [brew(2, null), brew(1, 1)], presets: [], people, session: null })).toMatchObject({ status: 'ready', bean: null, conditions: { waterWeight: 250 } });
  });
  it('豆の選び直しで、その豆の前回の条件に切り替える', () => {
    const brews = [brew(2, 2, { waterWeight: 300 }), brew(1, 1, { waterWeight: 200 })];
    const state = prepareTimer({ beans, brews, presets: [] }, beans[0]);
    expect(prepareTimer({ beans, brews, presets: [] }, beans[1], state).conditions.waterWeight).toBe(300);
  });
  it('戻ってきたとき、豆の名前は更新し、編集中の条件は維持する', () => {
    const state = editCondition(prepareTimer({ beans, brews: [], presets: [] }, beans[0]), 'waterWeight', 280);
    const edited = { ...beans[0], name: '新しい名前' };
    expect(restoreTimer({ beans: [edited], brews: [], presets: [], people, session: null }, state)).toMatchObject({ bean: edited, conditions: { waterWeight: 280 } });
  });
  it('続けて変えた条件は、それぞれそのときの状態に重なり、読み直しのあとも残る', () => {
    const state = prepareTimer({ beans, brews: [brew(1, 1)], presets: [] }, beans[0]);
    const typed = editCondition(editCondition(state, 'waterWeight', 251), 'waterWeight', 252);
    const both = editCondition(typed, 'waterTemp', 90);
    expect(both).toMatchObject({ conditions: { beanWeight: 15, waterWeight: 252, waterTemp: 90 } });
    const edited = { ...beans[0], name: '新しい名前' };
    expect(restoreTimer({ beans: [edited, beans[1]], brews: [brew(1, 1)], presets: [], people, session: null }, both)).toMatchObject({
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
    const state = prepareTimer({ beans, brews: [brew(1, 1)], presets: [] }, beans[0]);
    expect(restoreTimer({ beans, brews: [brew(1, 1, { waterWeight: 300 })], presets: [], people, session: null }, state)).toMatchObject({ conditions: { waterWeight: 300 } });
  });
  it('条件を書き換えていれば、もっと新しい抽出が加わっても（ほかの iPhone から届いたなど）書き換えを残す', () => {
    const state = prepareTimer({ beans, brews: [brew(1, 1)], presets: [] }, beans[0]);
    const added = { beans, brews: [brew(2, 1, { waterWeight: 300 }), brew(1, 1)], presets: [], people, session: null };
    expect(restoreTimer(added, editCondition(state, 'grind', 30))).toMatchObject({ conditions: { ...state.conditions, grind: 30 } });
    expect(restoreTimer(added, state)).toMatchObject({ conditions: { waterWeight: 300 } });
  });
  it('選択した豆が削除されていたら、初期値の豆を選び直す。豆なしの選択はそのまま', () => {
    const state = prepareTimer({ beans, brews: [], presets: [] }, beans[1]);
    expect(restoreTimer({ beans: [beans[0]], brews: [], presets: [], people, session: null }, state)).toMatchObject({ bean: beans[0] });
    expect(restoreTimer({ beans: [], brews: [], presets: [], people, session: null }, state)).toMatchObject({ status: 'ready', bean: null });
    expect(restoreTimer({ beans, brews: [], presets: [], people, session: null }, prepareTimer({ beans, brews: [], presets: [] }, null))).toMatchObject({ bean: null });
  });
  it('豆なしを選ぶと、豆なしの前回の条件と味わいを使う', () => {
    const brews = [brew(1, null, { waterWeight: 230, tastes: own(1, 0) }), brew(2, 1, { waterWeight: 300 })];
    const state = prepareTimer({ beans, brews, presets: [] }, null);
    expect(state.conditions.waterWeight).toBe(230);
    expect(previousBrew(state)?.id).toBe(1);
    expect(suggestionOf(state, gear)?.basis).toBe('前回は濃かった');
  });
  it('計測状態を復元し、経過時間は実時刻の差になる', () => {
    const restored = restoreTimer({ beans, brews: [], presets: [], people, session });
    expect(restored).toEqual({ status: 'running', bean: beans[1], session, endedAt: null, saveFailed: false });
    expect(elapsedSeconds(session.startedAt, 12000)).toBe(11);
    expect(restoreTimer({ beans, brews: [], presets: [], people, session }, { status: 'running', bean: beans[1], session, endedAt: 11000, saveFailed: true })).toMatchObject({ endedAt: 11000, saveFailed: true });
  });
  it('豆なしの計測状態を復元する', () => {
    expect(restoreTimer({ beans, brews: [], presets: [], people, session: { ...session, beanId: null } })).toMatchObject({ status: 'running', bean: null });
  });
  it('存在しない豆の計測状態は黙って別の豆にしない', () => {
    expect(() => restoreTimer({ beans: [], brews: [], presets: [], people, session })).toThrow('豆が見つかりません');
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
    const state = prepareTimer({ beans, brews: history, presets: [] }, beans[0]);
    expect(timerSuggestion(state, gear)).toBeNull();
    const tasted = prepareTimer({ ...state, brews: [brew(1, 1, { tastes: own(1, -1) })] }, beans[0], state);
    expect(timerSuggestion(tasted, gear)).toMatchObject({ spoken: '湯量を 270 g に上げる、前回は濃くて酸っぱかった', applicable: true });
    const applied = applySuggestion(tasted, gear);
    expect(applied.conditions.waterWeight).toBe(270);
    expect(applySuggestion(applied, gear)).toBe(applied);
    expect(applySuggestion(editConditions(applied, { waterWeight: 300 }), gear).conditions.waterWeight).toBe(300);
    const refreshed = prepareTimer({ beans, brews: tasted.brews, presets: [] }, beans[0], applied);
    expect(applySuggestion(refreshed, gear)).toBe(refreshed);
    const notesEdited = { ...refreshed, brews: refreshed.brews.map((item) => ({ ...item, notes: 'メモを修正' })) };
    expect(applySuggestion(notesEdited, gear)).toBe(notesEdited);
    expect(history[0].waterWeight).toBe(250);
  });
  it('いまの状態に当てはまる吹き出しを出す', () => {
    const snapshot = { beans, brews: [brew(1, 1, { tastes: own(0, 0) })], presets: [] };
    expect(timerTips({ status: 'loading' }, gear)).toEqual([]);
    expect(timerTips(prepareTimer({ beans: [], brews: [], presets: [] }, null), gear)).toEqual(['number', 'start']);
    expect(timerTips(prepareTimer({ beans: [], brews: [brew(1, null)], presets: [] }, null), gear)).toEqual(['number', 'start', 'bean']);
    expect(timerTips(prepareTimer(snapshot, beans[0]), gear)).toEqual(['number', 'start']);
    const suggested = prepareTimer({ ...snapshot, brews: [brew(1, 1, { tastes: own(1, 0) })] }, beans[0]);
    expect(timerTips(suggested, gear)).toEqual(['apply', 'start']);
    expect(timerTips(applySuggestion(suggested, gear), gear)).toEqual(['number', 'start']);
    const running = (now: TimerSession, endedAt: number | null = null): TimerState => ({ status: 'running', bean: beans[1], session: now, endedAt, saveFailed: false });
    expect(timerTips(running(session), gear)).toEqual(['pourEnd']);
    expect(timerTips(running(advanceSession(session, 21000)), gear)).toEqual(['pourStart', 'finish']);
    expect(timerTips(running(advanceSession(advanceSession(session, 21000), 41000)), gear)).toEqual(['pourEnd']);
    expect(timerTips(running(session, 21000), gear)).toEqual([]);
  });
  it('記録がなくプリセットを選んでいる用意は、それに沿って淹れることを案内し、数字を決めることは案内しない', () => {
    const chosen: Preset = { id: 1, name: 'はじめの一杯', country: null, beanWeight: 10, waterWeight: 160, grind: null, waterTemp: 90, pours: [], selected: true };
    expect(timerTips(prepareTimer({ beans: [], brews: [], presets: [chosen] }, null), gear)).toEqual(['start', 'follow', 'ownWay']);
    expect(timerTips(prepareTimer({ beans: [], brews: [], presets: [{ ...chosen, selected: false }] }, null), gear)).toEqual(['number', 'start']);
    expect(timerTips(prepareTimer({ beans, brews: [brew(1, 1)], presets: [chosen] }, beans[0]), gear)).toEqual(['start']);
    expect(timerTips(prepareTimer({ beans, brews: [brew(1, 1)], presets: [{ ...chosen, selected: false }] }, beans[0]), gear)).toEqual(['number', 'start', 'preset']);
  });
  it('終了したあとのプリセットの登録の吹き出しは、プリセットを選ばずに始めた一杯でだけ当てはまる', () => {
    const snapshot = { beans, brews: [brew(5, 2)], presets: [], people, session: null };
    const finished = (preset: TimerSession['preset']) => finishedTimer(snapshot, beans[1], brew(5, 2), { ...session, preset });
    expect(timerTips(finished(null), gear)).toEqual(['review', 'savePreset']);
    expect(timerTips(finished({ name: 'いつもの', country: null, pours: [] }), gear)).toEqual(['review']);
  });
  it('豆も記録もない人は何も知らず、ほかの人は、最初の一杯までのことと、使ったことのある機能を知っている', () => {
    const empty = { beans: [], brews: [], people, presets: [], session: null };
    expect(knownTips(empty)).toEqual([]);
    const known = knownTips({ ...empty, beans });
    expect(known).toEqual(expect.arrayContaining(['follow', 'ownWay', 'number', 'finish', 'record']));
    for (const id of ['photo', 'people', 'invite', 'savePreset', 'preset', 'filter'] as const) expect(known).not.toContain(id);
    expect(knownTips({ ...empty, brews: [brew(1, null)], people: [...people, { id: 2, name: 'はるか', counts: [] }] })).toEqual(expect.arrayContaining(['number', 'people', 'invite']));
  });
  it('この条件を続ける提案には反映操作がない', () => {
    const state = prepareTimer({ beans, brews: [brew(1, 1, { tastes: own(0, 0), beanWeight: null, waterWeight: null, grind: null, waterTemp: null })], presets: [] }, beans[0]);
    expect(timerSuggestion(state, gear)).toMatchObject({ text: 'この条件を続けます', applicable: false });
    expect(applySuggestion(state, gear)).toBe(state);
  });
  it('終了した状態と、読み直したあとの状態は、いまのプリセットの一覧を持つ', () => {
    const saved: Preset = { id: 1, name: 'いつもの', country: null, ...conditions, pours: [], selected: false };
    const snapshot = { beans, brews: [brew(5, 2)], presets: [saved], people, session: null };
    const finished = finishedTimer(snapshot, beans[1], brew(5, 2), session);
    expect(finished.presets).toEqual([saved]);
    expect(restoreTimer({ ...snapshot, presets: [saved, { ...saved, id: 2 }] }, finished)).toMatchObject({ status: 'finished', presets: [saved, { id: 2 }] });
  });
  it('終了後の状態は、保存した抽出が残っていれば読み直しで保ち（豆・抽出・人と、選び直すための豆の一覧は今の内容にする）、消えていれば用意に戻る', () => {
    const finished: TimerState = { status: 'finished', beans, brews: [brew(5, 2)], presets: [], bean: beans[1], brew: brew(5, 2), people: [], session };
    const renamed = { ...beans[1], name: '新しい名前' };
    const tasted = brew(5, 2, { notes: '記録の画面で書いた' });
    expect(restoreTimer({ beans: [beans[0], renamed], brews: [tasted], presets: [], people, session: null }, finished)).toEqual({ ...finished, beans: [beans[0], renamed], brews: [tasted], bean: renamed, brew: tasted, people });
    expect(restoreTimer({ beans: [beans[0]], brews: [brew(5, null)], presets: [], people, session: null }, finished)).toEqual({ ...finished, beans: [beans[0]], brews: [brew(5, null)], bean: null, brew: brew(5, null), people });
    expect(restoreTimer({ beans, brews: [brew(1, 1)], presets: [], people, session: null }, finished)).toMatchObject({ status: 'ready', bean: beans[0] });
  });
  it('計測をやめると、豆と条件が開始する前のままになる', () => {
    const measured = { ...session, waterWeight: 260, grind: 12 };
    expect(abandonedTimer({ beans, brews: [brew(1, 2)], presets: [] }, { status: 'running', bean: beans[1], session: measured, endedAt: null, saveFailed: false })).toMatchObject({
      status: 'ready', bean: beans[1], conditions: { beanWeight: 15, waterWeight: 260, grind: 12, waterTemp: null },
    });
  });
  it('豆を選ぶ面で登録した豆は、登録する前の一覧を読み直したあとでも選ばれる。同じ豆と、計測中は何も変えない', () => {
    const added = bean(3);
    const refreshed = restoreTimer({ beans, brews: [brew(1, 1)], presets: [], people, session: null }, prepareTimer({ beans, brews: [brew(1, 1)], presets: [] }, beans[0]));
    expect(chooseBean(refreshed, added, [added, ...beans])).toMatchObject({ status: 'ready', bean: added, beans: [added, ...beans], conditions: { waterWeight: 250 } });
    expect(chooseBean(refreshed, beans[0], beans)).toBe(refreshed);
    const running: TimerState = { status: 'running', bean: beans[1], session, endedAt: null, saveFailed: false };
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
    expect(flightTaste(prepareTimer({ beans, brews: [tasted], presets: [] }, beans[1]), page)).toEqual({ strength: 1, bias: 0 });
    expect(flightTaste(prepareTimer({ beans, brews: [tasted], presets: [] }, beans[0]), page)).toBeNull();
    expect(flightTaste(prepareTimer({ beans, brews: [brew(5, 2)], presets: [] }, beans[1]), page)).toBeNull();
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
  const ready = (data: Partial<Parameters<typeof prepareTimer>[0]> = {}, chosen: Bean | null = beans[0]) => prepareTimer({ beans, brews, presets, ...data }, chosen);
  const choose = (state: TimerState, id: number | null) => {
    const next = choosePreset(state, id);
    if (next.status !== 'ready') throw new Error('準備の状態になりません');
    return next;
  };
  const picked = (state: ReadyState) => state.presets.filter(({ selected }) => selected).map(({ id }) => id);

  it('選んでいる間の提案は条件だけを変え、淹れる予定はプリセットの予定を湯量に合わせる', () => {
    const selected = preset(1, { selected: true });
    const latest = brew(1, 1, { beanWeight: null, waterWeight: 250, grind: null, waterTemp: null, tastes: own(1, 0), pours });
    // 選んでいなければ注ぎ方の変更を提案する抽出でも、注ぎ方は変えない。
    const sour = [{ ...latest, tastes: own(0, -1) }];
    expect(timerSuggestion(ready({ presets: [], brews: sour }), gear)?.planText).toBe('注ぎ終わりを 1:55 に遅らせます');
    expect(timerSuggestion(ready({ presets: [selected], brews: sour }), gear)?.planText).toBe('');
    const state = ready({ presets: [selected], brews: [latest] });
    expect(timerSuggestion(state, gear)).toMatchObject({ planText: '', plan: undefined, spoken: '湯量を 270 g に上げる、前回は濃かった' });
    const applied = applySuggestion(state, gear);
    expect(applied.conditions.waterWeight).toBe(270);
    expect(applied.suggestedPours).toBeUndefined();
    expect(plannedPours(applied).map((p) => p.water)).toEqual([65, 160, 270]);
    const running = startSession(applied, 0);
    expect(sessionPlan(running)).toEqual(plannedPours(applied));
    expect(completedBrew(running, 10_000).pours).toEqual([{ start: 0, end: 10, water: 65 }]);
    expect(selected.pours).toEqual(pours);
  });
  it('反映した予定は、プリセットが選ばれた状態を読み直すと外れる', () => {
    const free = ready({ presets: [], brews: [brew(1, 1, { beanWeight: null, waterWeight: 250, tastes: own(0, 1), pours })] });
    const applied = applySuggestion(free, gear);
    expect(applied.suggestedPours).toBeDefined();
    expect(prepareTimer({ ...applied, presets: [] }, applied.bean, applied).suggestedPours).toEqual(applied.suggestedPours);
    const chosen = prepareTimer({ ...applied, presets: [preset(1, { selected: true })] }, applied.bean, applied);
    expect(chosen.suggestedPours).toBeUndefined();
    expect(plannedPours(chosen)).toEqual(pours);
  });
  it('空の条件の用意から、選ばれたプリセット付きで読み直すと、条件と予定が入る。直しても消しても、条件は変わらない', () => {
    const empty = ready({ brews: [], presets: [] });
    const selected = preset(1, { selected: true });
    const read = (state: ReadyState, list: Preset[]) => prepareTimer({ beans, brews: [], presets: list }, state.bean, state);
    const first = read(empty, [selected]);
    expect(first.conditions).toEqual({ beanWeight: 20, waterWeight: 250, grind: 30, waterTemp: 85 });
    expect(plannedPours(first)).toEqual(pours);
    expect(read(first, [{ ...selected, beanWeight: 18 }]).conditions).toEqual(first.conditions);
    expect(read(first, []).conditions).toEqual(first.conditions);
    expect(read(first, [preset(2, { selected: true, waterTemp: null })]).conditions.waterTemp).toBeNull();
  });
  it('選ぶと、条件がプリセットの値になり、その値から提案し直す。未入力の数字はいまの値を残す', () => {
    const state = ready();
    expect(timerSuggestion(state, gear)?.spoken).toBe('湯量を 320 g に上げる、前回は濃くて酸っぱかった');
    const first = choose(state, 1);
    expect(picked(first)).toEqual([1]);
    expect(first.conditions).toEqual({ beanWeight: 20, waterWeight: 250, grind: 30, waterTemp: 85 });
    expect(timerSuggestion(first, gear)?.spoken).toBe('挽き目を 11 クリック に下げる、前回は濃くて酸っぱかった');
    const second = choose(first, 2);
    expect(picked(second)).toEqual([2]);
    expect(second.conditions).toEqual({ beanWeight: 20, waterWeight: 180, grind: 30, waterTemp: 85 });
    expect(applySuggestion(second, gear).conditions).toEqual({ beanWeight: 20, waterWeight: 180, grind: 12, waterTemp: 85 });
  });
  it('提案を反映するか、条件を変えてから同じプリセットを選び直すと、プリセットの値に戻り、また提案する', () => {
    const first = choose(ready(), 1);
    expect(choose(editCondition(first, 'waterWeight', 300), 1)).toEqual(first);
    const applied = applySuggestion(first, gear);
    expect(applied.conditions).not.toEqual(first.conditions);
    expect(timerSuggestion(applied, gear)).toBeNull();
    expect(choose(applied, 1)).toEqual(first);
  });
  it('選んだあとの提案は、読み直しても、数字を手で変えても、計測をやめても、プリセットの値から始まる', () => {
    const first = choose(ready(), 1);
    const read = (state: ReadyState) => prepareTimer({ beans, brews, presets: state.presets }, state.bean, state);
    expect(read(first)).toEqual(first);
    const edited = editConditions(first, { waterTemp: 80 });
    expect(read(edited)).toEqual(edited);
    expect(suggestionOf(edited, gear)).toEqual(suggestionOf(first, gear));
    const abandon = (state: ReadyState) => abandonedTimer(state, { status: 'running', bean: state.bean, session: startSession(state, 5000), endedAt: null, saveFailed: false });
    expect(abandon(edited)).toEqual(edited);
    const applied = applySuggestion(first, gear);
    expect(read(applied)).toEqual(applied);
    expect(applySuggestion(abandon(applied), gear).conditions).toEqual(applied.conditions);
    // 自分の味わいだけが変われば、同じ値から提案し直す。
    const rated = prepareTimer({ beans, brews: [{ ...brews[0], tastes: own(0, 1) }], presets: applied.presets }, applied.bean, applied);
    expect(rated.conditions).toEqual(applied.conditions);
    expect(suggestionOf(rated, gear)).toMatchObject({ conditions: { beanWeight: 20, waterWeight: 250 }, basis: '前回は苦かった' });
  });
  it('選んだあとに前回の抽出が替わっても、条件と提案の出発点はプリセットの値のままで、替わった抽出の味わいから提案し直す', () => {
    const added = [brew(2, 1, { tastes: own(0, 1), waterWeight: 200, grind: 22 }), ...brews];
    const first = choose(ready(), 1);
    const next = prepareTimer({ ...first, brews: added }, first.bean, first);
    expect(next).toMatchObject({ conditions: first.conditions, origin: first.conditions });
    expect(suggestionOf(next, gear)).toMatchObject({ basis: '前回は苦かった', conditions: { beanWeight: 20, waterWeight: 250, waterTemp: 85 } });
    // プリセットの値が前回の条件と同じで、書き換えていなければ、どちらも替わった抽出の条件にする。
    const same = choose(ready({ presets: [preset(1, { ...brews[0], id: 1 })] }), 1);
    const fresh = { ...same, brews: added };
    expect(prepareTimer(fresh, same.bean, same)).toEqual(prepareTimer(fresh, same.bean));
  });
  it('外すと、予定が消え、条件と提案は選んだ豆の前回の抽出に戻る。もともと選んでいなければ、書き換えた条件を残す', () => {
    const none = choose(choose(ready(), 1), null);
    expect(picked(none)).toEqual([]);
    expect(none.conditions).toMatchObject({ beanWeight: 15, waterWeight: 300, grind: 10 });
    expect(plannedPours(none)).toEqual([]);
    expect(suggestionOf(none, gear)).toEqual(suggestionOf(ready(), gear));
    const edited = editCondition(ready(), 'waterWeight', 280);
    expect(choosePreset(edited, null)).toBe(edited);
    const running: TimerState = { status: 'running', bean: beans[1], session, endedAt: null, saveFailed: false };
    expect(choosePreset(running, 1)).toBe(running);
  });
  it('次の一杯は、選んだまま、条件は豆の前回の抽出から始まり、提案も出る。初めての豆ならプリセットの条件から始まる', () => {
    const chosen = [presets[0], preset(1, { selected: true })];
    const next = restoreTimer({ beans, brews, presets: chosen, people, session: null });
    if (next.status !== 'ready') throw new Error('準備の状態になりません');
    expect(next.conditions).toMatchObject({ waterWeight: 300, grind: 10 });
    expect(timerSuggestion(next, gear)).not.toBeNull();
    expect(plannedPours(next).map(({ water }) => water)).toEqual([70, 180, 300]);
    expect(chooseBean(next, beans[1], beans)).toMatchObject({ conditions: { beanWeight: 20, waterWeight: 250, grind: 30, waterTemp: 85 } });
  });
  it('選んだまま予定より遅れて淹れても、ちょうどよければ次の一杯も同じ条件を続ける', () => {
    const chosen = choose(ready(), 1);
    // 予定は 0:15、0:45、1:00、1:30、1:45。どの投も 10 秒遅れて押す。
    const session = [25_000, 55_000, 70_000, 100_000].reduce(advanceSession, startSession(chosen, 0));
    const brewed = { ...brew(2, 1), ...completedBrew(session, 115_000), startedAt: 5000, tastes: own(0, 0) };
    const next = restoreTimer({ beans, brews: [brewed, ...brews], presets: chosen.presets, people, session: null });
    if (next.status !== 'ready') throw new Error('準備の状態になりません');
    expect(next.conditions).toEqual(chosen.conditions);
    expect(timerSuggestion(next, gear)).toMatchObject({ spoken: 'この条件を続けます、前回はちょうどよかった', applicable: false });
    expect(plannedPours(next)).toEqual(pours);
  });
  it('予定は湯量に合わせて変わり、戻すと元の値になる。条件を変えても、プリセットは変わらない', () => {
    const chosen = choose(ready(), 1);
    const more = editConditions(chosen, { waterWeight: 300 });
    expect(plannedPours(more).map(({ water }) => water)).toEqual([70, 180, 300]);
    expect(plannedPours(editConditions(more, { waterWeight: 250 }))).toEqual(pours);
    expect(more.presets[1]).toEqual(preset(1, { selected: true }));
    expect(plannedPours(choose(chosen, 2))).toEqual([]);
  });
  it('直しても消しても、読み直したあとの用意の条件と、提案の出発点は変わらない', () => {
    const edited = editCondition(choose(ready(), 1), 'waterTemp', 80);
    const reread = (rows: Preset[]) => restoreTimer({ beans, brews, presets: rows, people, session: null }, edited);
    const fixed = reread([presets[0], preset(1, { selected: true, name: '直した', grind: 5, pours: pours.slice(0, 2) })]);
    if (fixed.status !== 'ready') throw new Error('準備の状態になりません');
    expect(fixed.conditions).toEqual({ beanWeight: 20, waterWeight: 250, grind: 30, waterTemp: 80 });
    expect(plannedPours(fixed)).toEqual(pours.slice(0, 2));
    expect(suggestionOf(fixed, gear)?.conditions).toMatchObject({ beanWeight: 20, waterTemp: 85 });
    const removed = reread([presets[0]]);
    expect(removed).toMatchObject({ conditions: { grind: 30, waterTemp: 80 }, presets: [presets[0]] });
    expect(suggestionOf(removed as ReadyState, gear)).toMatchObject({ conditions: { beanWeight: 20, waterTemp: 85 } });
    // 初めての豆で、条件がプリセットから決まっていたときも同じ
    const first = ready({ presets: [preset(1, { selected: true })] }, beans[1]);
    expect(first.conditions.grind).toBe(30);
    expect(restoreTimer({ beans, brews, presets: [], people, session: null }, first)).toMatchObject({ conditions: { grind: 30 } });
  });
  it('開始すると、名前と生産国と、そのときの湯量に合わせた予定が計測に写る。選んでいなければ null', () => {
    const state = editConditions(choose(ready(), 1), { waterWeight: 300 });
    expect(startSession(state, 5000)).toEqual({
      beanId: 1, startedAt: 5000, beanWeight: 20, waterWeight: 300, grind: 30, waterTemp: 85, pours: [FIRST_POUR],
      preset: { name: 'プリセット 1', country: 'kenya', pours: pours.map((pour, index) => ({ ...pour, water: [70, 180, 300][index] })) },
      origin: { beanWeight: 20, waterWeight: 250, grind: 30, waterTemp: 85 },
    });
    expect(startSession(ready(), 5000).preset).toBeNull();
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
    const state = restoreTimer({ beans, brews, presets: [], people, session: null }, previous);
    if (state.status !== 'ready') throw new Error('準備の状態になりません');
    return state;
  };
  const ready = (tastes: Brew['tastes'], extra: Partial<Brew> = {}) => read([brew(1, 1, { tastes, grind: 10, waterTemp: 92, ...extra })]);
  const pours = [50, 100, 150, 200, 250].map((water, i) => ({ start: i * 45, end: i * 45 + 20, water }));
  /** 挽き目と湯温が未入力の記録。注ぎ方を変える提案になる。 */
  const poured = { pours, grind: null, waterTemp: null };
  const shown = (state: ReadyState) => {
    const suggestion = timerSuggestion(state, gear);
    return { deltas: suggestion?.deltas ?? {}, spoken: suggestion?.spoken ?? '' };
  };

  /** 豆量だけを入れて、同じ味わいが 2 杯続いた用意。 */
  const beansOnly = (strength: number, bias: number) => read([2, 1].map((id) => brew(id, 1, { tastes: own(strength, bias), waterWeight: null })));
  it('豆量も、反映したあとの値と両軸の根拠を示す', () => {
    expect(shown(beansOnly(1, -1))).toEqual({
      deltas: { beanWeight: { direction: 'down', amount: 14.5, look: 'pending' } },
      spoken: '豆量を 14.5 g に下げる、前回は濃くて酸っぱかった',
    });
  });
  it('動きと読み上げは、いまの値から反映したあとの値へ向き、同じ値と未入力の項目には出さない', () => {
    const state = ready(own(0, -1));
    const grind = (value: number | null) => shown(editConditions(state, { grind: value }));
    expect(grind(12)).toEqual({ deltas: { grind: { direction: 'down', amount: 8, look: 'pending' } }, spoken: '挽き目を 8 クリック に下げる、前回は酸っぱかった' });
    expect(grind(6)).toMatchObject({ deltas: { grind: { direction: 'up', amount: 8, look: 'pending' } } });
    for (const value of [8, null]) expect(grind(value)).toEqual({ deltas: {}, spoken: '' });
  });
  it('注湯だけの変更も予告して一度で反映する。計測をやめても反映したままで、豆を替えれば予定は引き継がない', () => {
    const state = ready(own(1, 1), poured);
    expect(plannedPours(state)).toEqual([]);
    expect(timerTips(state, gear)).toContain('apply');
    expect(shown(state)).toEqual({ deltas: {}, spoken: '注ぎ終わりを 2 分 50 秒 に早めます、前回は濃くて苦かった' });
    expect(timerSuggestion(state, gear)?.planText).toBe('注ぎ終わりを 2:50 に早めます');
    const applied = applySuggestion(state, gear);
    expect(plannedPours(applied).at(-1)).toEqual({ start: 155, end: 170, water: 250 });
    expect(applySuggestion(applied, gear)).toBe(applied);
    expect(timerTips(applied, gear)).not.toContain('apply');
    expect(plannedPours(chooseBean(applied, beans[1], beans) as ReadyState)).toEqual([]);
    expect(abandonedTimer(applied, { status: 'running', bean: applied.bean, session: startSession(applied, 0), endedAt: null, saveFailed: false })).toEqual(applied);
    expect(pours.at(-1)?.end).toBe(200);
  });
  it('用意の間に同期で届いた記録が前回の抽出になれば、手で直した条件は残し、反映した予定を外して、届いた記録から提案し直す', () => {
    const applied = editConditions(applySuggestion(ready(own(1, 1), poured), gear), { waterTemp: 88 });
    expect(plannedPours(applied)).not.toEqual([]);
    // 評価が前回と同じでも、別の一杯なら提案し直す。
    for (const [tastes, basis] of [[own(1, 1), '前回は濃くて苦かった'], [own(0, 1), '前回は苦かった'], [[], undefined]] as const) {
      const state = read([brew(2, 1, { tastes: [...tastes], grind: 20, waterTemp: 80 }), ...applied.brews], applied);
      expect(state.conditions).toEqual({ beanWeight: 15, waterWeight: 250, grind: null, waterTemp: 88 });
      expect(plannedPours(state)).toEqual([]);
      expect(suggestionOf(state, gear)?.basis).toBe(basis);
    }
    // ほかの豆の記録では、前回の抽出が変わらない。
    const other = read([brew(2, 2, { tastes: own(0, 1) }), ...applied.brews], applied);
    expect(other.conditions).toEqual(applied.conditions);
    expect(plannedPours(other)).toEqual(plannedPours(applied));
    expect(timerSuggestion(other, gear)).toBeNull();
  });
  it('用意の間に同期で前回の抽出の評価が変われば、手で直した条件は残し、反映した予定を外して提案し直す', () => {
    const applied = editConditions(applySuggestion(ready(own(1, 1), poured), gear), { waterTemp: 88 });
    const rated = read([{ ...applied.brews[0], tastes: own(0, 1) }], applied);
    expect(rated.conditions).toEqual(applied.conditions);
    expect(plannedPours(rated)).toEqual([]);
    expect(suggestionOf(rated, gear)?.basis).toBe('前回は苦かった');
  });
  it('1 投の短縮を反映したら、注いでいる間は終了予定を参照でき、実績には押した時刻と予定の累計湯量が入る', () => {
    const state = ready(own(1, 1), { ...poured, beanWeight: 12, waterWeight: 192, pours: [{ start: 0, end: 100, water: 192 }] });
    const running = startSession(applySuggestion(state, gear), 0);
    expect(sessionPlan(running)).toEqual([{ start: 0, end: 70, water: 192 }]);
    expect(running.pours).toEqual([FIRST_POUR]);
    expect(advanceSession(running, 75_000).pours).toEqual([{ start: 0, end: 75, water: 192 }]);
  });
  it('反映した予定で淹れて評価すると、前の一杯の評価とも合わせて次を提案する', () => {
    const applied = applySuggestion(ready(own(1, 1), poured), gear);
    const plan = plannedPours(applied);
    const start = startSession(applied, 1_000_000);
    const times = plan.flatMap(({ start: from, end }) => [from, end ?? from]).slice(1, -1);
    const pressed = times.reduce((all, at) => advanceSession(all, start.startedAt + at * 1000), start);
    const second = { ...brew(2, 1), ...completedBrew(pressed, start.startedAt + 170_000), tastes: own(-1, -1) };
    expect(second).toMatchObject({ grind: null, waterTemp: null, pours: plan });
    const next = (brews: Brew[]) => timerSuggestion(read(brews), gear)?.spoken;
    // 前の一杯も合わせると、その注ぎ終わりの 3:20 までは戻さない。
    expect(next([second, ...applied.brews])).toBe('注ぎ終わりを 3 分 0 秒 に遅らせます、前回は薄くて酸っぱかった');
    expect(next([second])).toBe('注ぎ終わりを 3 分 20 秒 に遅らせます、前回は薄くて酸っぱかった');
  });
  it('豆量の提案は、手で変えた湯量が豆量以下なら出さない', () => {
    const state = beansOnly(-1, 1);
    expect(applySuggestion(state, gear).conditions.beanWeight).toBe(15.5);
    const invalid = editConditions(state, { waterWeight: 15 });
    expect(applySuggestion(invalid, gear)).toBe(invalid);
  });
  it('注ぎ方の提案は、手で変えた湯量に予告も予定も合わせる', () => {
    const late = [{ start: 0, end: 30, water: 60 }, { start: 60, end: 90, water: 280 }, { start: 330, end: 360, water: 300 }];
    const state = ready(own(1, -1), { beanWeight: null, waterWeight: 300, grind: null, waterTemp: null, pours: late });
    expect(timerSuggestion(state, gear)?.planText).toBe('2 投目を 215 g に減らし、3 投目を増やします');
    const missing = editConditions(state, { waterWeight: null });
    expect(applySuggestion(missing, gear)).toBe(missing);
    const edited = editConditions(state, { waterWeight: 192, waterTemp: 86 });
    expect(shown(edited)).toEqual({ deltas: {}, spoken: '2 投目を 138 g に減らし、3 投目を増やします、前回は濃くて酸っぱかった' });
    const applied = applySuggestion(edited, gear);
    expect(applied.conditions).toEqual({ beanWeight: null, waterWeight: 192, grind: null, waterTemp: 86 });
    expect(plannedPours(applied).map((p) => p.water)).toEqual([38, 176, 192]);
    expect(plannedPours(editConditions(applied, { waterWeight: 300 })).map((p) => p.water)).toEqual([60, 275, 300]);
    expect(plannedPours(editConditions(applied, { waterWeight: null }))).toEqual([]);
  });
  it('総湯量だけの変更に、時間や配分を変える予告を付けない', () => {
    const state = ready(own(1, 0), { beanWeight: 40, waterWeight: 100, grind: null, waterTemp: null, pours: [{ start: 0, end: 10, water: 100 }] });
    expect(timerSuggestion(state, gear)).toMatchObject({ planText: '', spoken: '湯量を 120 g に上げる、前回は濃かった' });
    expect(plannedPours(applySuggestion(state, gear))).toEqual([{ start: 0, end: 10, water: 120 }]);
    for (const waterWeight of [120, null]) {
      const edited = editConditions(state, { waterWeight });
      expect(applySuggestion(edited, gear)).toBe(edited);
    }
  });
  it('反映で変わるのは、変わったあとの値を出している項目だけで、手で書き換えた項目と未入力に戻した項目は変えない', () => {
    const edited = editConditions(ready(own(0, -1)), { beanWeight: 18, waterWeight: 280, waterTemp: null });
    const applied = applySuggestion(edited, gear);
    expect(applied.conditions).toEqual({ beanWeight: 18, waterWeight: 280, grind: 8, waterTemp: null });
    expect(shown(applied)).toEqual({ deltas: {}, spoken: '' });
    expect(shown(editConditions(applied, { grind: 12 }))).toEqual({ deltas: {}, spoken: '' });
  });
  it('すべての項目が提案と同じ値なら、反映しても何も変わらない', () => {
    const same = editConditions(ready(own(0, -1)), { grind: 8 });
    expect(applySuggestion(same, gear)).toBe(same);
  });
  it('未入力なら手元で合わせる量だけ示す。反映の対象にはしない', () => {
    const manual = ready(own(0, -1), { beanWeight: null, waterWeight: null, grind: null, waterTemp: null });
    const grind = { direction: 'down', amount: 2, look: 'manual' };
    expect(shown(manual)).toEqual({ deltas: { grind }, spoken: '挽き目を 2 クリック細かくしてください、前回は酸っぱかった' });
    expect(shown(editConditions(manual, { grind: 5 })).deltas).toMatchObject({ grind });
    expect(applySuggestion(manual, gear)).toBe(manual);
  });
  it('続けるときは動きがなく、読み上げで続けることを伝える', () => {
    expect(shown(ready(own(0, 0)))).toEqual({ deltas: {}, spoken: 'この条件を続けます、前回はちょうどよかった' });
  });
});
