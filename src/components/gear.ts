import { useSyncExternalStore } from 'react';
import GearStorage from 'expo-sqlite/kv-store';

// 持っている器具。grinder はミル、thermometer は湯温を測れるもの（温度計か、温度を決められるケトル）。
export type Gear = { grinder: boolean; thermometer: boolean };
// loading は端末から読む前、unanswered は未回答（初回の案内の画面を出す）。
export type GearState = Gear | 'loading' | 'unanswered';

// 端末の中に JSON で置く。
const KEY = 'gear';

let state: GearState = 'loading';
const listeners = new Set<() => void>();

function show(next: GearState) {
  state = next;
  for (const listener of listeners) listener();
}

// 端末に残してから、画面に反映する。
export async function saveGear(gear: Gear): Promise<void> {
  await GearStorage.setItemAsync(KEY, JSON.stringify(gear));
  show(gear);
}

// これまでの利用者か。プリセットは、答えを残す前に初回の案内が入れるので数えない。
export const hasHistory = ({ beans, brews, session }: { beans: readonly unknown[]; brews: readonly unknown[]; session: object | null }) =>
  beans.length > 0 || brews.length > 0 || session !== null;

// 端末から読む。まだ答えがない、これまでの利用者（existing）は、両方を持っているとする。そうでなければ未回答。
export async function loadGear(existing: () => boolean | Promise<boolean>): Promise<void> {
  if (state !== 'loading') return;
  const saved = await GearStorage.getItemAsync(KEY);
  if (saved !== null) show(JSON.parse(saved));
  else if (await existing()) await saveGear({ grinder: true, thermometer: true });
  else show('unanswered');
}

// すべてのデータの消去では、端末の答えをデータより先に消し（forgetGear）、すべてが済んでから初回の案内の画面に戻る（askGear）。
export const forgetGear = () => GearStorage.removeItemAsync(KEY);
export const askGear = () => show('unanswered');

// ミルがないと答えた。
export const lacksGrinder = () => typeof state === 'object' && !state.grinder;

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const useGear = (): GearState => useSyncExternalStore(subscribe, () => state);
