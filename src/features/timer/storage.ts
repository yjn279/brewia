import type { Bean, Brew, BrewEdit, NewBrew, Person, TimerSession } from '@/domain/types';
import { checkRecord, withSaved, type RecordDraft } from '@/features/records/model';
import { completedBrew, restoreTimer, savedSessionBrew, type TimerSnapshot, type TimerState } from './model';

export const SAVED_NOTICE = '抽出を保存しました';

type TimerStorage = {
  listBeans: () => Promise<Bean[]>;
  listBrews: () => Promise<Brew[]>;
  listPeople: () => Promise<Person[]>;
  loadTimerSession: () => Promise<TimerSession | null>;
  clearTimerSession: () => Promise<void>;
  createBrew: (input: NewBrew) => Promise<Brew>;
};

// 抽出が保存済みなら、残っている計測状態だけを消去する。
export async function readTimer(storage: TimerStorage): Promise<TimerSnapshot> {
  const beans = await storage.listBeans();
  const brews = await storage.listBrews();
  const people = await storage.listPeople();
  let session = await storage.loadTimerSession();
  if (session && savedSessionBrew(brews, session)) {
    await storage.clearTimerSession();
    session = null;
  }
  return { beans, brews, people, session };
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

// 抽出の確定と味の評価のページの「確定」の保存。before は下書きを書き始めた（最後に読み直した）抽出。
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
