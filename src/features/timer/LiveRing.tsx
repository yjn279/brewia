import { useEffect, useState, type ReactNode } from 'react';
import { useReduceMotion } from '@/components/Fade';
import type { Pour } from '@/domain/types';
import { elapsedMs } from '@/logic/timer';
import { timerRing } from './progress';
import { Ring, type RingLine } from './Ring';

// 線を読み直す間隔（ミリ秒）。15 秒で 1 周する線が、1 回に 1 度ほど進む。
const FRAME_MS = 40;
// 線の位置の刻み（1 周の分割数）。これより小さい進みでは描き直さない。
const STEPS = 720;

const round = (value: number) => Math.round(value * STEPS) / STEPS;

type Reading = { pours: readonly Pour[]; plan: readonly Pour[]; startedAt: number; endedAt: number | null };

// still では、時計と同じく 1 秒ごとに進める。現在時刻が開始より前なら線を出さない（理由は時計が出す）。
function read({ pours, plan, startedAt, endedAt }: Reading, still: boolean): RingLine | null {
  const now = endedAt ?? Date.now();
  if (now < startedAt) return null;
  const elapsed = elapsedMs(startedAt, now);
  const { phase, arc } = timerRing(pours, plan, still ? Math.floor(elapsed / 1000) * 1000 : elapsed);
  return { phase, arc: arc && { from: round(arc.from), to: round(arc.to) } };
}

// 計測中の円。線の描き直しはここに閉じ、children（時計）は描き直さない。
export function LiveRing({ diameter, pours, plan, startedAt, endedAt, children }: Reading & { diameter: number; children: ReactNode }) {
  const still = useReduceMotion();
  const [line, setLine] = useState(() => read({ pours, plan, startedAt, endedAt }, still));
  useEffect(() => {
    const tick = () => {
      const next = read({ pours, plan, startedAt, endedAt }, still);
      setLine((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    };
    tick();
    if (endedAt !== null) return;
    const interval = setInterval(tick, FRAME_MS);
    return () => clearInterval(interval);
  }, [pours, plan, startedAt, endedAt, still]);
  return <Ring diameter={diameter} line={line}>{children}</Ring>;
}
