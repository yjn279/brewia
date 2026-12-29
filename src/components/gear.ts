import { useSyncExternalStore } from 'react';
import GearStorage from 'expo-sqlite/kv-store';
import type { Gear } from '@/domain/types';
import { ALL_GEAR } from '@/logic/defaults';
import { createSignal } from '@/logic/signal';

// 持っている道具の答え。端末の中だけに JSON で置き、同期には入れない。
const KEY = 'gear';
/** 最初のページの、答える前の切り替え。 */
export const NO_GEAR: Gear = { grinder: false, thermometer: false };

// null は、最初のページで聞いているあいだ。どちらにするかを決めるまでは undefined。
let answer: Gear | null | undefined;
const changed = createSignal();

function settle(next: Gear | null) {
  if (next === answer) return;
  answer = next;
  changed.notify();
}

export const gearAnswer = () => answer;
export const useGearAnswer = () => useSyncExternalStore(changed.subscribe, gearAnswer);

// 条件の欄と初期値に使う道具。決めるまでは、どの欄も隠さない。聞いているあいだは、最初のページの初めの切り替えと同じにする。
export const currentGear = (): Gear => (answer === undefined ? ALL_GEAR : answer ?? NO_GEAR);
export const useGear = () => useSyncExternalStore(changed.subscribe, currentGear);

// 端末の答え（なければ null）から、いまの答えを decide で決め、変わっていれば端末に残す。null なら、最初のページで聞く。読めないか、残せなければ例外で、何も変わらない。
export async function decideGear(decide: (saved: Gear | null) => Gear | null): Promise<Gear> {
  const text = answer ? null : await GearStorage.getItemAsync(KEY);
  const saved: Gear | null = answer ?? (text === null ? null : JSON.parse(text));
  const next = decide(saved);
  if (next === null || next === saved) settle(next);
  else await saveGear(next);
  return currentGear();
}

// 端末に残してから、画面に及ぼす。残せなければ例外で、何も変わらない。
export async function saveGear(next: Gear): Promise<void> {
  await GearStorage.setItemAsync(KEY, JSON.stringify(next));
  settle(next);
}
