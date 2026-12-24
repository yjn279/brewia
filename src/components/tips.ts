import { useLayoutEffect, useState } from 'react';
import TipStorage from 'expo-sqlite/kv-store';

// 初めての操作を教える吹き出し（Tip）の名前。並びは優先の順で、いまの画面に当てはまるもののうち、まだできていない最初の 1 つだけを出す。
// 下から出る面の中のもの（photo、invite）を先に置き、後ろの画面の吹き出しより優先する。
const TIPS = [
  'photo', 'invite',
  'dial', 'apply', 'number', 'start', 'pourEnd', 'pourStart', 'finish', 'review', 'taste', 'people', 'savePreset', 'bean', 'preset', 'addBean', 'record', 'addRecord', 'filter',
] as const;
export type TipId = (typeof TIPS)[number];

// 最初の一杯を淹れて記録するまでの吹き出し。できるか閉じるまで、同じ場面が来るたびに出す。
// ほかの吹き出しは、使わなくても一杯を終えられる機能のもので、読めるだけの間（tip.read）出せば、使わなくても二度と出さない。
export const BASICS: readonly TipId[] = ['number', 'dial', 'start', 'pourEnd', 'pourStart', 'finish', 'review', 'taste', 'apply', 'record'];

// もう出さない吹き出しの名前を、端末の中に JSON の配列で置く。
const KEY = 'doneTips';
// 前の形の置き場所。逆に、OLD_TIPS のうちまだ出す吹き出しの名前の配列を持つ。
const OLD_KEY = 'tips';
const OLD_TIPS: readonly TipId[] = ['number', 'pourEnd', 'pourStart', 'taste', 'apply'];

// もう出さない吹き出し。端末から読むまでは null で、1 つも出ない。
let done: readonly TipId[] | null = null;
// いまの画面に当てはまる吹き出し。
const wanted: TipId[] = [];
const listeners = new Set<() => void>();

const notify = () => { for (const listener of listeners) listener(); };

function show(next: typeof done) {
  done = next;
  notify();
}

// 端末に残せなくても操作は続け、そのことだけを残す。
function save(next: readonly TipId[]) {
  show(next);
  TipStorage.setItemAsync(KEY, JSON.stringify(next)).catch((cause: unknown) => console.error('吹き出しの印を残せませんでした。', cause));
}

// 端末から読む。まだ決めていなければ、known（もう知っているはずの操作）だけを、出さないことにする。前の形があれば、そこで済んでいたものも出さず、残っていたものは引き続き出す。
export async function loadTips(known: readonly TipId[]): Promise<void> {
  if (done !== null) return;
  try {
    const saved = await TipStorage.getItemAsync(KEY);
    if (saved !== null) { show(JSON.parse(saved)); return; }
    const old = await TipStorage.getItemAsync(OLD_KEY);
    const left: readonly TipId[] | null = old === null ? null : JSON.parse(old);
    save(left === null ? known : [...new Set([...known, ...OLD_TIPS])].filter((id) => !left.includes(id)));
    if (old !== null) await TipStorage.removeItemAsync(OLD_KEY);
  } catch (cause) {
    console.error('吹き出しの印を読み込めませんでした。', cause);
  }
}

export const isTipLeft = (id: TipId) => done !== null && !done.includes(id);

// 指した操作ができたか、吹き出しを閉じた。その吹き出しは二度と出ない。
export function finishTip(id: TipId) {
  if (done !== null && !done.includes(id)) save([...done, id]);
}

// 「使い方」。すべての吹き出しを、もう一度出す。
export const resetTips = () => save([]);

// すべてのデータの消去。次にタイマーを読み込んだときに決め直す。
export async function forgetTips(): Promise<void> {
  await TipStorage.removeItemAsync(KEY);
  show(null);
}

// いま出す 1 つ。
const currentTip = (): TipId | null => TIPS.find((id) => wanted.includes(id) && isTipLeft(id)) ?? null;

// id がいまの画面に当てはまることを伝え、出す 1 つが決まるたびに listener に渡す。返す関数で取り消す。
export function wantTip(id: TipId | null, listener: (current: TipId | null) => void): () => void {
  const listen = () => listener(currentTip());
  listeners.add(listen);
  if (id !== null) wanted.push(id);
  notify();
  return () => {
    listeners.delete(listen);
    if (id !== null) wanted.splice(wanted.indexOf(id), 1);
    notify();
  };
}

// id が、いま出す 1 つか。id が null なら、当てはまらない。画面の吹き出しがすべて名乗り出て、出す 1 つが決まるまでは null。
export function useTip(id: TipId | null): boolean | null {
  const [current, setCurrent] = useState<TipId | null>();
  useLayoutEffect(() => wantTip(id, setCurrent), [id]);
  return current === undefined ? null : id !== null && current === id;
}
