import { createRepository, type Repository } from '@/db/repository';
import { createTestDb } from '@/db/testing';
import type { TimerSession } from '@/domain/types';
import { APP_DEFAULT_CONDITIONS } from '@/logic/defaults';
import { addLap, restoreTimer, timerSuggestion } from './model';
import { finishTimer, readTimer } from './storage';

let repository: Repository;
let session: TimerSession;
beforeEach(async () => {
  repository = createRepository(await createTestDb());
  const bean = await repository.createBean({ name: '豆', roaster: '焙煎所', country: null, region: '', farm: '', variety: '', process: null, roast: null, priceJpy: null, notes: '' });
  session = { ...APP_DEFAULT_CONDITIONS, beanId: bean.id, startedAt: 1000, laps: [] };
});

describe('計測の保存と復旧', () => {
  it('開始 → ラップ 2 回 → 復元 → 終了 → 味わい → 提案がつながる', async () => {
    await repository.saveTimerSession(session);
    const one = addLap(session, 12000);
    await repository.saveTimerSession(one);
    const two = addLap(one, 31000);
    await repository.saveTimerSession(two);
    const restored = await readTimer(repository);
    expect(restored.snapshot.session).toEqual(two);
    expect(restoreTimer(restored.snapshot).status).toBe('running');
    const saved = await finishTimer(repository, two, 151600);
    expect(saved).toMatchObject({ durationSec: 151, laps: two.laps, taste: null });
    expect(await repository.loadTimerSession()).toBeNull();
    expect((await repository.listBrews())[0]).toEqual(saved);
    await repository.setBrewTaste(saved.id, { strength: 1, bias: -1 });
    const state = restoreTimer((await readTimer(repository)).snapshot);
    if (state.status !== 'ready') throw new Error('計測前の表示ではありません');
    expect(timerSuggestion(state)?.kind).toBe('adjust');
  });
  it('抽出保存失敗では、計測状態を消去しない', async () => {
    await repository.saveTimerSession(session);
    jest.spyOn(repository, 'createBrew').mockRejectedValueOnce(new Error('保存失敗'));
    await expect(finishTimer(repository, session, 10000)).rejects.toThrow('保存失敗');
    expect(await repository.loadTimerSession()).toEqual(session);
    expect(await repository.listBrews()).toHaveLength(0);
  });
  it('計測状態の消去失敗後に再試行しても、二重保存せず終了時刻も変わらない', async () => {
    await repository.saveTimerSession(session);
    jest.spyOn(repository, 'clearTimerSession').mockRejectedValueOnce(new Error('消去失敗'));
    await expect(finishTimer(repository, session, 10000)).rejects.toThrow('消去失敗');
    const saved = await finishTimer(repository, session, 20000);
    expect(saved.durationSec).toBe(9);
    expect(await repository.listBrews()).toHaveLength(1);
    expect(await repository.loadTimerSession()).toBeNull();
  });
  it('保存直後にアプリが終了しても、次の読み込みで残った計測状態を片付ける', async () => {
    await repository.saveTimerSession(session);
    jest.spyOn(repository, 'clearTimerSession').mockRejectedValueOnce(new Error('中断'));
    await expect(finishTimer(repository, session, 10000)).rejects.toThrow('中断');
    const loaded = await readTimer(repository);
    expect(loaded.notice).toBe('抽出を保存しました。');
    expect(loaded.snapshot.session).toBeNull();
    expect(restoreTimer(loaded.snapshot).status).toBe('ready');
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
  it('計測中の豆が削除されていたら、保存されなかったことを伝える', async () => {
    await repository.saveTimerSession(session);
    await repository.deleteBean(session.beanId);
    const loaded = await readTimer(repository);
    expect(loaded.notice).toContain('抽出は保存されていません');
    expect(restoreTimer(loaded.snapshot).status).toBe('empty');
    expect(await repository.loadTimerSession()).toBeNull();
  });
  it('読み込みと復旧の失敗を呼び出し元へ返す', async () => {
    jest.spyOn(repository, 'listBrews').mockRejectedValueOnce(new Error('読み込み失敗'));
    await expect(readTimer(repository)).rejects.toThrow('読み込み失敗');
    await repository.saveTimerSession(session);
    await repository.deleteBean(session.beanId);
    jest.spyOn(repository, 'clearTimerSession').mockRejectedValueOnce(new Error('復旧失敗'));
    await expect(readTimer(repository)).rejects.toThrow('復旧失敗');
  });
});
