import { useSyncExternalStore } from 'react';
import GearStorage from 'expo-sqlite/kv-store';
import { ALL_GEAR } from '@/domain/gear';
import type { Gear } from '@/domain/types';
import { createSignal } from '@/logic/signal';

// 持っている道具の答え。端末の中だけに JSON で置き、同期には入れない。
const KEY = 'gear';

// 条件の欄に使う答え。端末から読むまでは、どの欄も隠さない。
let gear: Readonly<Gear> = ALL_GEAR;
// 端末に残っている答え。残せなかったときは、画面をここに戻す。
let stored: Readonly<Gear> = ALL_GEAR;
// 最初のページで聞いているか。
let asking = false;
const changed = createSignal();

export const currentGear = () => gear;
export const useGear = () => useSyncExternalStore(changed.subscribe, currentGear);
export const isAsking = () => asking;
export const useAsking = () => useSyncExternalStore(changed.subscribe, isAsking);

function show(next: Readonly<Gear>) {
  gear = next;
  changed.notify();
}

// 端末の答え。なければ null で、読めなければ例外。
async function readGear(): Promise<Readonly<Gear> | null> {
  const text = await GearStorage.getItemAsync(KEY);
  if (text === null) return null;
  const saved: Readonly<Gear> = JSON.parse(text);
  if (typeof saved.grinder !== 'boolean' || typeof saved.thermometer !== 'boolean') throw new Error('道具の答えが読めません。');
  return saved;
}

async function write(next: Readonly<Gear>): Promise<void> {
  await GearStorage.setItemAsync(KEY, JSON.stringify(next));
  stored = next;
}

// 端末の答えを読み、画面の欄に及ぼす。答えがなければ、両方を持っているとして扱う。読めなければ例外で、何も変わらない。
export async function loadGear(): Promise<Readonly<Gear>> {
  stored = (await readGear()) ?? ALL_GEAR;
  show(stored);
  return stored;
}

// タイマーの読み込みで、答えを決める。答えがなく、used（豆か記録か計測中の状態がある）なら両方ありとして残し、そうでなければ最初のページで聞く。
// 読めないか、残せなければ例外。
export async function decideGear(used: boolean): Promise<Readonly<Gear>> {
  const saved = await readGear();
  if (saved === null && used) await saveGear(ALL_GEAR);
  else {
    stored = saved ?? ALL_GEAR;
    show(stored);
  }
  asking = saved === null && !used;
  changed.notify();
  return gear;
}

// 最初のページの答え。端末に残せたら、画面の欄に及ぼして聞き終える。残せなければ例外で、聞いたままにする。
export async function answerGear(next: Readonly<Gear>): Promise<void> {
  await write(next);
  asking = false;
  show(next);
}

// 直前の保存。保存は順に行う。
let saving: Promise<unknown> = Promise.resolve();

// すぐに画面の欄に及ぼして、端末に残す。残すのは、自分の番が来たときの画面の答え。残せなければ例外で、端末に残っている答えに戻る。
export function saveGear(next: Readonly<Gear>): Promise<void> {
  show(next);
  const save = saving.then(() => write(gear)).catch((cause: unknown) => {
    show(stored);
    throw cause;
  });
  saving = save.catch(() => {});
  return save;
}
