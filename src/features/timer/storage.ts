import type { Bean, Brew, NewBrew, TimerSession } from '@/domain/types';
import { completedBrew, restoreTimer, savedSessionBrew, type TimerSnapshot, type TimerState } from './model';

export const SAVED_NOTICE = '抽出を保存しました';

type TimerStorage = {
  listBeans: () => Promise<Bean[]>;
  listBrews: () => Promise<Brew[]>;
  loadTimerSession: () => Promise<TimerSession | null>;
  clearTimerSession: () => Promise<void>;
  createBrew: (input: NewBrew) => Promise<Brew>;
};

// 抽出が保存済みなら、残っている計測状態だけを消去する。
export async function readTimer(storage: TimerStorage): Promise<TimerSnapshot> {
  const beans = await storage.listBeans();
  const brews = await storage.listBrews();
  let session = await storage.loadTimerSession();
  if (session && savedSessionBrew(brews, session)) {
    await storage.clearTimerSession();
    session = null;
  }
  return { beans, brews, session };
}

// 「確定」のあとの次の一杯の用意。前の用意を引き継がずに作り直す。
// current は処理を始める時点の状態で、先に積まれた読み直しで味わいの状態でなくなっていれば、そのまま返す。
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
