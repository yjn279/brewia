import { useEffect } from 'react';
import { createSignal } from '@/logic/signal';

// 同期で届いた記録の取り込みと、いま出している画面との受け渡し。
// 計測中と、何かを開いて直しているあいだは、画面が useHoldImport で取り込みを止める。取り込みが済むと、画面は onImported で知って読み直す。

let holds = 0;
const released = createSignal();
const imported = createSignal();

// 返す関数を呼ぶまで、届いた記録を取り込まない。
export function holdImport(): () => void {
  holds += 1;
  return () => {
    holds -= 1;
    if (holds === 0) released.notify();
  };
}

// held のあいだ、届いた記録を取り込まない。
export function useHoldImport(held: boolean) {
  useEffect(() => (held ? holdImport() : undefined), [held]);
}

export const isImportHeld = () => holds > 0;
export const onImportReleased = released.subscribe;
export const notifyImported = imported.notify;
export const onImported = imported.subscribe;
