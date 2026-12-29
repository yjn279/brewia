import { useSyncExternalStore } from 'react';
import GearStorage from 'expo-sqlite/kv-store';
import type { Gear } from '@/domain/types';
import { ALL_GEAR } from '@/logic/defaults';
import { createSignal } from '@/logic/signal';

// 持っている道具の答え。端末の中だけに JSON で置き、同期には入れない。
const KEY = 'gear';

// 端末から読むまでは undefined。
let answer: Gear | undefined;
const changed = createSignal();

function settle(next: Gear) {
  if (next === answer) return;
  answer = next;
  changed.notify();
}

const currentAnswer = () => answer;
export const useGearAnswer = () => useSyncExternalStore(changed.subscribe, currentAnswer);

// 条件の欄と初期値に使う道具。端末から読むまでは、どの欄も隠さない。
export const currentGear = (): Gear => answer ?? ALL_GEAR;
export const useGear = () => useSyncExternalStore(changed.subscribe, currentGear);

// 端末から読む。答えがなければ、両方を持っているとみなす。読めなければ例外。
export async function loadGear(): Promise<Gear> {
  if (answer === undefined) {
    const saved = await GearStorage.getItemAsync(KEY);
    settle(saved === null ? ALL_GEAR : JSON.parse(saved));
  }
  return currentGear();
}

// 端末に残してから、画面に及ぼす。残せなければ例外で、何も変わらない。
export async function saveGear(next: Gear): Promise<void> {
  await GearStorage.setItemAsync(KEY, JSON.stringify(next));
  settle(next);
}
