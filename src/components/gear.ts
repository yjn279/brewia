import { useSyncExternalStore } from 'react';
import GearStorage from 'expo-sqlite/kv-store';
import { ALL_GEAR } from '@/domain/gear';
import type { Gear } from '@/domain/types';
import { createSignal } from '@/logic/signal';

// 持っている道具の答え。端末の中だけに JSON で置き、同期には入れない。
const KEY = 'gear';

// 条件の欄に使う答え。端末から読むまでは、どの欄も隠さない。
let gear: Readonly<Gear> = ALL_GEAR;
const changed = createSignal();

export const currentGear = () => gear;
export const useGear = () => useSyncExternalStore(changed.subscribe, currentGear);

function show(next: Readonly<Gear>) {
  gear = next;
  changed.notify();
}

// 端末の答えを読み、画面の欄に及ぼす。答えがなければ、両方を持っているとする。読めなければ例外で、何も変わらない。
export async function loadGear(): Promise<Readonly<Gear>> {
  const text = await GearStorage.getItemAsync(KEY);
  const next: Readonly<Gear> = text === null ? ALL_GEAR : JSON.parse(text);
  if (typeof next.grinder !== 'boolean' || typeof next.thermometer !== 'boolean') throw new Error('道具の答えが読めません。');
  show(next);
  return next;
}

// すぐに画面の欄に及ぼして、端末に残す。残せなければ例外で、前の答えに戻る。
export async function saveGear(next: Readonly<Gear>): Promise<void> {
  const previous = gear;
  show(next);
  try {
    await GearStorage.setItemAsync(KEY, JSON.stringify(next));
  } catch (cause) {
    show(previous);
    throw cause;
  }
}
