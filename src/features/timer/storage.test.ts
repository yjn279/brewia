import { createRepository, type Repository } from '@/db/repository';
import { createTestDb } from '@/db/testing';
import { isAsking } from '@/components/gear';
import { ALL_GEAR as gear } from '@/domain/gear';
import { SELF_ID } from '@/domain/people';
import type { TimerSession } from '@/domain/types';
import { FIRST_POUR } from '@/logic/pours';
import { advanceSession, applySuggestion, choosePreset, completedBrew, plannedPours, restoreTimer, sessionPlan, startSession, timerSuggestion, type FinishedState, type RunningState } from './model';
import { checkRecord, recordDraft, withSaved } from '@/features/records/model';
import { abandonTimer, finishTimer, nextTimer, readTimer, resumeTimer, saveTasting } from './storage';

jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: { getItemAsync: async () => null, setItemAsync: async () => {} } }));

let repository: Repository;
let session: TimerSession;
beforeEach(async () => {
  repository = createRepository(await createTestDb());
  const bean = await repository.createBean({ name: '豆', roaster: '焙煎所', country: null, region: '', farm: '', variety: '', process: null, roast: null, priceJpy: null, notes: '' });
  session = { beanWeight: 15, waterWeight: 250, grind: null, waterTemp: null, beanId: bean.id, startedAt: 1000, pours: [FIRST_POUR], preset: null };
});

describe('計測の保存と復旧', () => {
  it('答えがないとき、豆も記録も計測中の状態もなければ最初のページで聞き、どれかがあれば聞かない', async () => {
    const asks = async () => { await readTimer(repository); return isAsking(); };
    expect(await asks()).toBe(false);
    repository = createRepository(await createTestDb());
    expect(await asks()).toBe(true);
    await repository.saveTimerSession({ ...session, beanId: null });
    expect(await asks()).toBe(false);
    await finishTimer(repository, { ...session, beanId: null }, 151600);
    expect(await asks()).toBe(false);
  });

  it('開始 → 投目 → 復元 → 注いでいる途中で終了 → 味わい → 提案がつながる', async () => {
    await repository.saveTimerSession(session);
    const one = advanceSession(session, 12000);
    await repository.saveTimerSession(one);
    const two = advanceSession(one, 31000);
    await repository.saveTimerSession(two);
    const restored = await readTimer(repository);
    expect(restored.session).toEqual(two);
    expect(restoreTimer(restored).status).toBe('running');
    const saved = await finishTimer(repository, two, 151600);
    expect(saved).toMatchObject({ durationSec: 150, pours: [{ start: 0, end: 10, water: null }, { start: 30, end: 150, water: null }], tastes: [] });
    expect(await repository.loadTimerSession()).toBeNull();
    expect((await repository.listBrews())[0]).toEqual(saved);
    await repository.updateBrew(saved.id, { ...saved, tastes: [{ personId: SELF_ID, taste: { strength: 1, bias: -1 } }] });
    const state = restoreTimer(await readTimer(repository));
    if (state.status !== 'ready') throw new Error('計測前の表示ではありません');
    expect(timerSuggestion(state, gear)?.applicable).toBe(true);
  });
  it('提案の予定は再開後も残り、実績には押した時刻と予定の累計湯量が入って、そのまま保存できる', async () => {
    const pours = [50, 100, 150, 200, 250].map((water, i) => ({ start: i * 45, end: i * 45 + 20, water }));
    const brew = await repository.createBrew({ ...completedBrew(session, 201_000), pours });
    await repository.updateBrew(brew.id, { ...brew, tastes: [{ personId: SELF_ID, taste: { strength: 1, bias: 1 } }] });
    const state = restoreTimer(await readTimer(repository));
    if (state.status !== 'ready') throw new Error('計測前の表示ではありません');
    const applied = applySuggestion(state, gear);
    const start = startSession(applied, 300_000);
    expect(start.preset).toBeNull();
    expect(sessionPlan(start).at(-1)?.end).toBe(170);
    await repository.saveTimerSession(advanceSession(start, 329_000));
    const running = restoreTimer(await readTimer(repository));
    if (running.status !== 'running') throw new Error('計測中の表示ではありません');
    expect(sessionPlan(running.session)).toEqual(plannedPours(applied));
    const saved = await finishTimer(repository, advanceSession(running.session, 345_000), 371_000);
    expect(saved.pours).toEqual([{ start: 0, end: 30, water: 50 }, { start: 45, end: 70, water: 100 }]);
    expect((await repository.getBrew(brew.id))?.pours).toEqual(pours);
  });
  it('「確定」のあとは、先に読み直しが積まれていても終了後の状態から用意に戻り、用意ならそのまま', async () => {
    await repository.saveTimerSession(session);
    const brew = await finishTimer(repository, session, 151000);
    const finished: FinishedState = { status: 'finished', beans: await repository.listBeans(), brews: await repository.listBrews(), presets: [], bean: (await repository.listBeans())[0], brew, people: await repository.listPeople(), session };
    const refreshed = restoreTimer(await readTimer(repository), finished);
    expect(refreshed).toEqual(finished);
    const ready = await nextTimer(repository, refreshed);
    expect(ready).toMatchObject({ status: 'ready', bean: finished.bean, conditions: { waterWeight: 250 } });
    expect(await nextTimer(repository, ready)).toBe(ready);
  });
  it('「確定」は、タイマーで書き換えた項目だけを保存し、記録の画面で先に確定した内容を消さない', async () => {
    await repository.saveTimerSession(session);
    const brew = await finishTimer(repository, session, 151000);
    const draft = { ...recordDraft(brew), notes: 'タイマーで書いた' };
    const friend = await repository.createPerson('ゆい');
    const tastes = [{ personId: SELF_ID, taste: { strength: 1, bias: -1 } }, { personId: friend.id, taste: { strength: 0, bias: 1 } }];
    await repository.updateBrew(brew.id, { ...brew, tastes, grind: 5 });
    await saveTasting(repository, brew, draft);
    expect(await repository.getBrew(brew.id)).toMatchObject({ notes: 'タイマーで書いた', tastes, grind: 5 });
  });
  it('「確定」は、タイマーで直した総抽出時間・条件・投目を保存し、記録の画面で先に確定した投目の数字を消さない', async () => {
    await repository.saveTimerSession(session);
    const brew = await finishTimer(repository, session, 151000);
    const initial = recordDraft(brew);
    const draft = {
      ...initial, durationSec: 120, waterTemp: 90,
      pours: [{ ...initial.pours[0], start: 10, end: 30 }],
    };
    await repository.updateBrew(brew.id, { ...brew, pours: [{ start: 0, end: 150, water: 200 }] });
    await saveTasting(repository, brew, draft);
    expect(await repository.getBrew(brew.id)).toMatchObject({ durationSec: 120, waterTemp: 90, pours: [{ start: 10, end: 30, water: 200 }] });
  });
  it('「確定」は、同じ項目を両方で書き換えたらタイマーの内容にし、タイマーで書き換えがなければ保存しない', async () => {
    await repository.saveTimerSession(session);
    const brew = await finishTimer(repository, session, 151000);
    const edited = await repository.updateBrew(brew.id, { ...brew, notes: '記録の画面で書いた' });
    const update = jest.spyOn(repository, 'updateBrew');
    await saveTasting(repository, brew, recordDraft(brew));
    expect(update).not.toHaveBeenCalled();
    await saveTasting(repository, brew, { ...recordDraft(brew), notes: 'タイマーで書いた' });
    expect(await repository.getBrew(brew.id)).toEqual({ ...edited, notes: 'タイマーで書いた' });
  });
  it('抽出の確定の「確定」は保存後の抽出を返し、それを基準にすると、味わいの画面で何も書かない「確定」は書き込まない', async () => {
    await repository.saveTimerSession(session);
    const brew = await finishTimer(repository, session, 151000);
    const initial = recordDraft(brew);
    const draft = { ...initial, waterTemp: 90 };
    const saved = await saveTasting(repository, brew, draft);
    expect(saved).toEqual(await repository.getBrew(brew.id));
    expect(saved.waterTemp).toBe(90);
    const next = withSaved(draft, brew, saved);
    expect(checkRecord(saved, next).changed).toBe(false);
    const update = jest.spyOn(repository, 'updateBrew');
    expect(await saveTasting(repository, saved, next)).toEqual(saved);
    expect(update).not.toHaveBeenCalled();
  });
  it('抽出の確定で選び直した豆は、記録の画面で先に確定した項目を消さずに保存され、次の一杯の初めの豆と条件と提案のもとになる', async () => {
    await repository.saveTimerSession(session);
    const brew = await finishTimer(repository, session, 151000);
    const other = await repository.createBean({ name: '選び直した豆', roaster: '', country: null, region: '', farm: '', variety: '', process: null, roast: null, priceJpy: null, notes: '' });
    await repository.updateBrew(brew.id, { ...brew, waterTemp: 88, tastes: [{ personId: SELF_ID, taste: { strength: 1, bias: 0 } }] });
    const saved = await saveTasting(repository, brew, { ...recordDraft(brew), beanId: other.id });
    expect(saved).toMatchObject({ beanId: other.id, waterTemp: 88 });
    const finished: FinishedState = { status: 'finished', beans: [], brews: [], presets: [], bean: null, brew: saved, people: [], session };
    const ready = await nextTimer(repository, finished);
    if (ready.status !== 'ready') throw new Error('計測前の表示ではありません');
    expect(ready).toMatchObject({ bean: other, conditions: { waterTemp: 88 } });
    expect(timerSuggestion(ready, gear)?.applicable).toBe(true);
  });
  it('「確定」は、抽出が消されていれば保存せずに失敗する', async () => {
    await repository.saveTimerSession(session);
    const brew = await finishTimer(repository, session, 151000);
    await repository.deleteBrew(brew.id);
    await expect(saveTasting(repository, brew, { ...recordDraft(brew), notes: 'タイマーで書いた' })).rejects.toThrow('見つかりません');
    expect(await repository.listBrews()).toHaveLength(0);
  });
  it('抽出保存失敗では、計測状態を消去しない', async () => {
    await repository.saveTimerSession(session);
    jest.spyOn(repository, 'createBrew').mockRejectedValueOnce(new Error('保存失敗'));
    await expect(finishTimer(repository, session, 10000)).rejects.toThrow('保存失敗');
    expect(await repository.loadTimerSession()).toEqual(session);
    expect(await repository.listBrews()).toHaveLength(0);
  });
  it('計測をやめると、抽出を残さずに計測状態が消え、用意に戻る。消せなければ計測が続く', async () => {
    await repository.saveTimerSession(session);
    const running: RunningState = { status: 'running', bean: (await repository.listBeans())[0], session, endedAt: null, saveFailed: false, listed: false };
    jest.spyOn(repository, 'clearTimerSession').mockRejectedValueOnce(new Error('消去失敗'));
    await expect(abandonTimer(repository, running)).rejects.toThrow('消去失敗');
    expect(await repository.loadTimerSession()).toEqual(session);
    expect(await abandonTimer(repository, running)).toMatchObject({ status: 'ready', bean: running.bean, conditions: { beanWeight: 15, waterWeight: 250 } });
    expect(await repository.loadTimerSession()).toBeNull();
    expect(await repository.listBrews()).toHaveLength(0);
  });
  it('プリセットを選んで始めた計測は、開き直してからやめても、選んだときの用意と提案に戻る', async () => {
    const brew = await repository.createBrew(completedBrew(session, 151_000));
    await repository.updateBrew(brew.id, { ...brew, tastes: [{ personId: SELF_ID, taste: { strength: 0, bias: -1 } }] });
    const { id } = await repository.createPreset({ name: 'いつもの', country: null, beanWeight: 18, waterWeight: 300, grind: 20, waterTemp: 90, pours: [] });
    await repository.selectPreset(id);
    const chosen = choosePreset(restoreTimer(await readTimer(repository)), id);
    if (chosen.status !== 'ready') throw new Error('計測前の表示ではありません');
    expect(timerSuggestion(chosen, gear)?.conditions).toMatchObject({ beanWeight: 18, waterWeight: 300 });
    await repository.saveTimerSession(startSession(chosen, 200_000));
    const running = restoreTimer(await readTimer(repository));
    if (running.status !== 'running') throw new Error('計測中の表示ではありません');
    expect(await abandonTimer(repository, running)).toEqual(chosen);
  });
  it('終了を取り消すと、注いでいる途中の計測に戻り、もう一度終了すると抽出は 1 件だけになる', async () => {
    const pouring = advanceSession(advanceSession(session, 12000), 31000);
    await repository.saveTimerSession(pouring);
    await repository.createPreset({ name: 'いつもの', country: null, beanWeight: 15, waterWeight: 250, grind: null, waterTemp: null, pours: [] });
    const [bean] = await repository.listBeans();
    const brew = await finishTimer(repository, pouring, 60000);
    await repository.updateBrew(brew.id, { ...brew, notes: '消えるメモ' });
    const resumed = await resumeTimer(repository, { status: 'finished', beans: [bean], brews: [brew], presets: [], bean, brew, people: [], session: pouring });
    expect(resumed).toEqual({ status: 'running', bean, session: pouring, endedAt: null, saveFailed: false, listed: true });
    expect(restoreTimer(await readTimer(repository))).toEqual(resumed);
    expect(await repository.listBrews()).toHaveLength(0);
    if (resumed.status !== 'running') throw new Error('計測中の表示ではありません');
    expect(await finishTimer(repository, resumed.session, 90000)).toMatchObject({ durationSec: 90, notes: '', pours: [{ start: 0, end: 10 }, { start: 30, end: 90 }] });
    expect(await repository.listBrews()).toHaveLength(1);
  });
  it('終了した抽出が消されていれば、計測に戻ろうとしても、失敗せずに用意に戻る', async () => {
    await repository.saveTimerSession(session);
    const brew = await finishTimer(repository, session, 60000);
    await repository.deleteBrew(brew.id);
    expect(await resumeTimer(repository, { status: 'finished', beans: [], brews: [brew], presets: [], bean: null, brew, people: [], session })).toMatchObject({ status: 'ready' });
    expect(await repository.loadTimerSession()).toBeNull();
  });
  it('終了の保存に失敗したあとに計測へ戻ると、抽出だけが保存されていても消え、二重に残らない', async () => {
    await repository.saveTimerSession(session);
    const failed: RunningState = { status: 'running', bean: (await repository.listBeans())[0], session, endedAt: 10000, saveFailed: true, listed: false };
    expect(await resumeTimer(repository, failed)).toEqual({ ...failed, endedAt: null, saveFailed: false, listed: false });
    jest.spyOn(repository, 'clearTimerSession').mockRejectedValueOnce(new Error('消去失敗'));
    await expect(finishTimer(repository, session, 10000)).rejects.toThrow('消去失敗');
    expect(await resumeTimer(repository, failed)).toEqual({ ...failed, endedAt: null, saveFailed: false, listed: false });
    expect(await repository.listBrews()).toHaveLength(0);
    expect(await repository.loadTimerSession()).toEqual(session);
  });
  it('計測状態の消去失敗後に再試行しても、二重保存せず終了時刻も変わらない', async () => {
    await repository.saveTimerSession(session);
    jest.spyOn(repository, 'clearTimerSession').mockRejectedValueOnce(new Error('消去失敗'));
    await expect(finishTimer(repository, session, 10000)).rejects.toThrow('消去失敗');
    const saved = await finishTimer(repository, session, 20000);
    expect(saved.durationSec).toBe(10);
    expect(await repository.listBrews()).toHaveLength(1);
    expect(await repository.loadTimerSession()).toBeNull();
  });
  it('保存直後にアプリが終了しても、次の読み込みで残った計測状態を片付ける', async () => {
    await repository.saveTimerSession(session);
    jest.spyOn(repository, 'clearTimerSession').mockRejectedValueOnce(new Error('中断'));
    await expect(finishTimer(repository, session, 10000)).rejects.toThrow('中断');
    const loaded = await readTimer(repository);
    expect(loaded.session).toBeNull();
    expect(restoreTimer(loaded).status).toBe('ready');
    expect(await repository.listBrews()).toHaveLength(1);
  });
  it('保存の結果取得が失敗しても、再試行で重複を作らない', async () => {
    await repository.saveTimerSession(session);
    const create = repository.createBrew;
    jest.spyOn(repository, 'createBrew').mockImplementationOnce(async (input) => {
      await create(input);
      throw new Error('結果取得失敗');
    });
    await expect(finishTimer(repository, session, 10000)).rejects.toThrow('結果取得失敗');
    await finishTimer(repository, session, 20000);
    expect(await repository.listBrews()).toHaveLength(1);
  });
  it('選んだプリセットは、開き直しても、次の一杯でも選ばれたまま。計測中に直しても消しても、その計測の予定は変わらない', async () => {
    const pours = [{ start: 0, end: 15, water: 60 }, { start: 45, end: 60, water: 250 }];
    const input = { name: 'いつもの', country: 'kenya' as const, beanWeight: 15, waterWeight: 250, grind: null, waterTemp: null, pours };
    const { id } = await repository.createPreset(input);
    await repository.selectPreset(id);
    const ready = restoreTimer(await readTimer(repository));
    if (ready.status !== 'ready') throw new Error('計測前の表示ではありません');
    expect(ready.presets).toEqual([{ ...input, id, selected: true }]);
    const running = startSession(ready, 1000);
    await repository.saveTimerSession(running);
    await repository.updatePreset(id, { ...input, name: '直した', pours: [] });
    await repository.deletePreset(id);
    const loaded = await readTimer(repository);
    expect(loaded.session?.preset).toEqual({ name: 'いつもの', country: 'kenya', pours });
    const brew = await finishTimer(repository, advanceSession(advanceSession(running, 17_000), 47_000), 65_000);
    expect(brew.pours).toEqual([{ start: 0, end: 15, water: 60 }, { start: 45, end: 65, water: 250 }]);
    const resumed = await resumeTimer(repository, { status: 'finished', beans: ready.beans, brews: [brew], presets: [], bean: ready.bean, brew, people: [], session: running });
    expect(resumed).toMatchObject({ status: 'running', session: { preset: running.preset } });
  });
  it('豆なしで計測し、保存できる', async () => {
    const bare = { ...session, beanId: null, beanWeight: null, waterWeight: null };
    await repository.saveTimerSession(bare);
    const restored = restoreTimer(await readTimer(repository));
    expect(restored).toMatchObject({ status: 'running', bean: null });
    expect(await finishTimer(repository, bare, 30000)).toMatchObject({ beanId: null, beanWeight: null, waterWeight: null, durationSec: 30, pours: [{ start: 0, end: 30, water: null }] });
  });
  it('計測中の豆が削除されても、計測は豆なしで続き、保存できる', async () => {
    await repository.saveTimerSession(session);
    await repository.deleteBean(session.beanId as number);
    const loaded = await readTimer(repository);
    expect(loaded.session).toEqual({ ...session, beanId: null });
    const state = restoreTimer(loaded);
    if (state.status !== 'running') throw new Error('計測中の表示ではありません');
    expect(state.bean).toBeNull();
    expect(await finishTimer(repository, state.session, 20000)).toMatchObject({ beanId: null });
    expect(await repository.loadTimerSession()).toBeNull();
  });
  it('保存のあとに豆が削除されても、保存済みの計測として片付け、二重に保存しない', async () => {
    await repository.saveTimerSession(session);
    jest.spyOn(repository, 'clearTimerSession').mockRejectedValueOnce(new Error('中断'));
    await expect(finishTimer(repository, session, 10000)).rejects.toThrow('中断');
    await repository.deleteBean(session.beanId as number);
    const loaded = await readTimer(repository);
    expect(loaded.session).toBeNull();
    expect(await repository.listBrews()).toHaveLength(1);
  });
  it('読み込みと復旧の失敗を呼び出し元へ返す', async () => {
    jest.spyOn(repository, 'listBrews').mockRejectedValueOnce(new Error('読み込み失敗'));
    await expect(readTimer(repository)).rejects.toThrow('読み込み失敗');
    await repository.saveTimerSession(session);
    await repository.createBrew(completedBrew(session, 10000));
    jest.spyOn(repository, 'clearTimerSession').mockRejectedValueOnce(new Error('復旧失敗'));
    await expect(readTimer(repository)).rejects.toThrow('復旧失敗');
  });
});
