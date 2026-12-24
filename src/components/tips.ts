import { useSyncExternalStore } from 'react';
import TipStorage from 'expo-sqlite/kv-store';

// 初めての操作を教える吹き出し（Tip）の印。まだできていない操作の名前を、端末の中に JSON の配列で置く。
// number は数字を決める、pourEnd は注ぎ終わりを押す、pourStart は次の注ぎ始めを押す、taste は味わいを選ぶ、apply は提案を反映する。
const TIPS = ['number', 'pourEnd', 'pourStart', 'taste', 'apply'] as const;
export type TipId = (typeof TIPS)[number];

const KEY = 'tips';

// まだできていない操作。端末から読むまでは null で、吹き出しは 1 つも出ない。
let left: readonly TipId[] | null = null;
const listeners = new Set<() => void>();

function show(next: typeof left) {
  left = next;
  for (const listener of listeners) listener();
}

// 印を書き換える。端末に残せなくても操作は続け、そのことだけを残す。
function save(next: readonly TipId[]) {
  show(next);
  TipStorage.setItemAsync(KEY, JSON.stringify(next)).catch((cause: unknown) => console.error('吹き出しの印を残せませんでした。', cause));
}

// 端末から印を読む。まだ決めていなければ、初めて使う人（beginner。豆も記録もない）にはすべてを、ほかの人には 1 つも出さないと決める。
export async function loadTips(beginner: boolean): Promise<void> {
  if (left !== null) return;
  try {
    const saved = await TipStorage.getItemAsync(KEY);
    if (saved === null) save(beginner ? TIPS : []);
    else show(JSON.parse(saved));
  } catch (cause) {
    console.error('吹き出しの印を読み込めませんでした。', cause);
  }
}

export const isTipLeft = (id: TipId) => left?.includes(id) ?? false;

// 指した操作ができたか、吹き出しを閉じた。その吹き出しは二度と出ない。
export function finishTip(id: TipId) {
  if (left?.includes(id)) save(left.filter((other) => other !== id));
}

// 「使い方」。すべての吹き出しを、もう一度出す。
export const resetTips = () => save(TIPS);

// すべてのデータの消去。次にタイマーを読み込んだときに、初めて使う人かどうかから決め直す。
export async function forgetTips(): Promise<void> {
  await TipStorage.removeItemAsync(KEY);
  show(null);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// id の吹き出しをまだ出すか。
export const useTip = (id: TipId | null) => useSyncExternalStore(subscribe, () => id !== null && isTipLeft(id));
