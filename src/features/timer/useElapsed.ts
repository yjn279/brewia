import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { elapsedSeconds } from '@/logic/timer';

export type Elapsed = { seconds: number; error: null } | { seconds: null; error: string };

function read(startedAt: number | null, endedAt: number | null): Elapsed {
  if (startedAt === null) return { seconds: 0, error: null };
  try { return { seconds: elapsedSeconds(startedAt, endedAt ?? Date.now()), error: null }; }
  catch (cause) { return { seconds: null, error: cause instanceof Error ? cause.message : '経過時間を計算できませんでした。' }; }
}

// 時計と残り時間が出す経過秒。計測前（startedAt が null）は 0、終了後（endedAt がある）は終了時の秒で止まる。
// 開始から数えた秒の変わり目に読み直すので、使う部品どうしで同じ刻みで変わる。アプリを前に戻した直後も読み直す。
export function useElapsed(startedAt: number | null, endedAt: number | null): Elapsed {
  const [elapsed, setElapsed] = useState(() => read(startedAt, endedAt));
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      clearTimeout(timeout);
      setElapsed(read(startedAt, endedAt));
      if (startedAt !== null && endedAt === null) timeout = setTimeout(tick, 1000 - ((((Date.now() - startedAt) % 1000) + 1000) % 1000));
    };
    tick();
    const subscription = AppState.addEventListener('change', (next) => { if (next === 'active') tick(); });
    return () => { clearTimeout(timeout); subscription.remove(); };
  }, [startedAt, endedAt]);
  return elapsed;
}
