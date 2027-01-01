import { useSyncExternalStore } from 'react';
import GearStorage from 'expo-sqlite/kv-store';
import { ALL_GEAR } from '@/domain/gear';
import type { Gear } from '@/domain/types';
import { createSignal } from '@/logic/signal';

// 持っている道具の答え。端末の中だけに JSON で置き、同期には入れない。
const KEY = 'gear';

// 画面に使う答え。欄、円の位置、提案は、どれもこれを見る。端末から読むまでは、どの欄も隠さない。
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

// 直前の読み書き。端末の読み書きは、呼んだ順に 1 つずつ行う。
let last: Promise<unknown> = Promise.resolve();
// 残し終えていない切り替えの数。
let saving = 0;

function inTurn(task: () => Promise<void>): Promise<void> {
  const run = last.then(task);
  last = run.catch(() => {});
  return run;
}

// 読んだ答えを画面に及ぼす。残し終えていない切り替えがあれば、画面はそちらのままにする。
function adopt(next: Readonly<Gear>) {
  stored = next;
  if (saving === 0) show(next);
}

// 端末の答えを読み、画面に及ぼす。答えがなければ、両方を持っているとして扱う。読めなければ例外で、何も変わらない。
export const loadGear = () => inTurn(async () => adopt((await readGear()) ?? ALL_GEAR));

// タイマーの読み込みで、答えを決める。答えがなく、used（豆か記録か計測中の状態がある）なら両方ありとして残し、そうでなければ最初のページで聞く。
// 読めないか、残せなければ例外。
export const decideGear = (used: boolean) => inTurn(async () => {
  const saved = await readGear();
  if (saved === null && used) await write(ALL_GEAR);
  asking = saved === null && !used;
  adopt(saved ?? ALL_GEAR);
  changed.notify();
});

// 最初のページの下にある画面の読み直し。最初のページは、これが済んでから答えを残して閉じる。
let reload: () => Promise<void> = () => Promise.resolve();
export const setReloadBeforeAnswer = (task: () => Promise<void>) => { reload = task; };
export const reloadBeforeAnswer = () => reload();

// 最初のページの答え。端末に残せたら、画面に及ぼして聞き終える。残せなければ例外で、聞いたままにする。
export const answerGear = (next: Readonly<Gear>) => inTurn(async () => {
  await write(next);
  asking = false;
  show(next);
});

// すぐに画面に及ぼして、端末に残す。残すのは、自分の番が来たときの画面の答え。残せなければ例外で、端末に残っている答えに戻る。
export function saveGear(next: Readonly<Gear>): Promise<void> {
  saving += 1;
  show(next);
  return inTurn(async () => {
    try { await write(gear); }
    catch (cause) {
      show(stored);
      throw cause;
    }
    finally { saving -= 1; }
  });
}
