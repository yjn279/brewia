import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { elapsedSeconds } from '@/logic/timer';

const REFRESH_MS = 250;

// 時刻の読み直しを待つ部品。1 つでもある間だけ、1 つの間隔で読み直す。止まっている間隔は、アプリが前面に戻ったときに補う。
const readers = new Set<() => void>();
let stop: (() => void) | null = null;

function start(): () => void {
  const tick = () => { for (const read of readers) read(); };
  const interval = setInterval(tick, REFRESH_MS);
  const subscription = AppState.addEventListener('change', (next) => { if (next === 'active') tick(); });
  return () => { clearInterval(interval); subscription.remove(); };
}

function follow(read: () => void): () => void {
  readers.add(read);
  stop ??= start();
  return () => {
    readers.delete(read);
    if (readers.size > 0) return;
    stop?.();
    stop = null;
  };
}

const rest = () => () => {};

// 経過秒。端末の時刻が開始より前で計算できなければ、その理由の文。
type Elapsed = number | string;

function readElapsed(startedAt: number | null, endedAt: number | null): Elapsed {
  if (startedAt === null) return 0;
  try { return elapsedSeconds(startedAt, endedAt ?? Date.now()); }
  catch (cause) { return cause instanceof Error ? cause.message : '経過時間を計算できませんでした。'; }
}

// 計測の経過秒から select で選んだ値。計測前（startedAt が null）は 0、「終了」を押したあと（endedAt がある）は終了の時点で止まる。値が変わったときだけ描き直す。
export function useElapsed<Value extends number | string>(startedAt: number | null, endedAt: number | null, select: (elapsed: Elapsed) => Value): Value {
  return useSyncExternalStore(startedAt === null || endedAt !== null ? rest : follow, () => select(readElapsed(startedAt, endedAt)));
}
