import type { Bean, Brew, NewBrew, TimerSession } from '@/domain/types';
import { completedBrew, savedSessionBrew, type TimerSnapshot } from './model';

export const SAVED_NOTICE = '抽出を保存しました。';

type TimerStorage = {
  listBeans: () => Promise<Bean[]>;
  listBrews: () => Promise<Brew[]>;
  loadTimerSession: () => Promise<TimerSession | null>;
  clearTimerSession: () => Promise<void>;
  createBrew: (input: NewBrew) => Promise<Brew>;
};

// 抽出が保存済みなら、残っている計測状態だけを消去する。
export async function readTimer(storage: TimerStorage): Promise<{ snapshot: TimerSnapshot; notice: string | null }> {
  const beans = await storage.listBeans();
  const brews = await storage.listBrews();
  let session = await storage.loadTimerSession();
  let notice: string | null = null;
  if (session && savedSessionBrew(brews, session)) {
    await storage.clearTimerSession();
    session = null;
    notice = SAVED_NOTICE;
  }
  return { snapshot: { beans, brews, session }, notice };
}

export async function finishTimer(storage: TimerStorage, session: TimerSession, endedAt: number): Promise<Brew> {
  const existing = savedSessionBrew(await storage.listBrews(), session);
  const brew = existing ?? await storage.createBrew(completedBrew(session, endedAt));
  await storage.clearTimerSession();
  return brew;
}
