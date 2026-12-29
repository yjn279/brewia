import type { Bean, Brew, BrewEdit, Gear, NewBrew, Person, Preset, TimerSession } from '@/domain/types';
import { checkRecord, withSaved, type RecordDraft } from '@/features/records/model';
import { abandonedTimer, answeredGear, completedBrew, findBean, restoreTimer, savedSessionBrew, type FinishedState, type ReadyState, type RunningState, type TimerSnapshot, type TimerState } from './model';

export const SAVED_NOTICE = '抽出を保存しました';

type TimerStorage = {
  listBeans: () => Promise<Bean[]>;
  listBrews: () => Promise<Brew[]>;
  listPeople: () => Promise<Person[]>;
  listPresets: () => Promise<Preset[]>;
  decideGear: (decide: (saved: Gear | null) => Gear | null) => Promise<Gear>;
  loadTimerSession: () => Promise<TimerSession | null>;
  clearTimerSession: () => Promise<void>;
  createBrew: (input: NewBrew) => Promise<Brew>;
  reopenBrew: (id: number, session: TimerSession) => Promise<TimerSession>;
};

// 抽出が保存済みなら、残っている計測状態だけを消去する。previous は読み直す前の状態で、豆も記録もなかった端末に記録が届いたことを見分ける。
export async function readTimer(storage: TimerStorage, previous: TimerState = { status: 'loading' }): Promise<TimerSnapshot> {
  const beans = await storage.listBeans();
  const brews = await storage.listBrews();
  const people = await storage.listPeople();
  const presets = await storage.listPresets();
  let session = await storage.loadTimerSession();
  if (session && savedSessionBrew(brews, session)) {
    await storage.clearTimerSession();
    session = null;
  }
  const gear = await storage.decideGear((saved) => answeredGear(saved, { beans, brews, session }, previous));
  return { beans, brews, people, presets, gear, session };
}

// 「確定」のあとの次の一杯の用意。前の用意を引き継がずに作り直す。
// current は処理を始める時点の状態で、先に積まれた読み直しで終了後の状態でなくなっていれば、そのまま返す。
export async function nextTimer(storage: TimerStorage, current: TimerState): Promise<TimerState> {
  if (current.status !== 'finished') return current;
  return restoreTimer(await readTimer(storage));
}

export async function finishTimer(storage: TimerStorage, session: TimerSession, endedAt: number): Promise<Brew> {
  const existing = savedSessionBrew(await storage.listBrews(), session);
  const brew = existing ?? await storage.createBrew(completedBrew(session, endedAt));
  await storage.clearTimerSession();
  return brew;
}

// 計測をやめて、用意に戻す。計測中の状態は、ほかの読み込みがすべて済んでから消す。
export async function abandonTimer(storage: TimerStorage, running: RunningState): Promise<ReadyState> {
  const ready = abandonedTimer(await readTimer(storage), running);
  await storage.clearTimerSession();
  return ready;
}

// 終了を取り消して、「終了」を押す直前の計測中に戻す。保存した抽出は消える。
// 終了の保存に失敗したときは、抽出が保存されていなければ、計測中の状態がそのまま残っている。終了したあとに抽出が消されていれば、戻る計測もないので用意にする。
export async function resumeTimer(storage: TimerStorage, state: RunningState | FinishedState): Promise<TimerState> {
  const running = { status: 'running', presets: await storage.listPresets(), endedAt: null, saveFailed: false } as const;
  const brew = savedSessionBrew(await storage.listBrews(), state.session);
  if (!brew) return state.status === 'finished' ? nextTimer(storage, state) : { ...running, bean: state.bean, session: state.session };
  const beans = await storage.listBeans();
  const session = await storage.reopenBrew(brew.id, state.session);
  const bean = findBean(beans, session.beanId);
  if (bean === undefined) throw new Error('抽出の豆が見つかりません。');
  return { ...running, bean, session };
}

// 抽出の確定と味わいの画面の「確定」の保存。before は下書きを書き始めた（最後に読み直した）抽出。
// 保存されている今の抽出を読み、下書きを載せ替えて、タイマーで書き換えた項目だけを今の内容に重ねて保存する。書き換えが残らなければ保存しない。
// 返すのは保存後の抽出（保存しなければ今の抽出）で、使う側はこれを以後の比べの基準にする。
export async function saveTasting(
  storage: { getBrew: (id: number) => Promise<Brew | null>; updateBrew: (id: number, edit: BrewEdit) => Promise<Brew> },
  before: Brew, draft: RecordDraft,
): Promise<Brew> {
  const latest = await storage.getBrew(before.id);
  if (latest === null) throw new Error('抽出の記録が見つかりません。');
  const { changed, edit } = checkRecord(latest, withSaved(draft, before, latest));
  if (!changed) return latest;
  if (edit === null) throw new Error('抽出の記録の入力に誤りがあります。');
  return storage.updateBrew(latest.id, edit);
}
