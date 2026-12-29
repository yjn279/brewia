import { useSyncExternalStore } from 'react';
import { Keyboard } from 'react-native';
import { failed } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import type { Provider } from '@/db';
import { createSignal } from '@/logic/signal';
import { currentAccount, useAccount } from './account';

// 画面から始めた、アカウントの処理。画面を離れても進むので、画面の外に 1 つだけ持ち、終えるまで次の操作を受けない。

// Provider は、その相手を紐付けるか外す操作。
type Operation = 'signIn' | Provider | 'signOut' | 'delete';

// account は、処理を始めたときのアカウント。
let working: { operation: Operation; account: ReturnType<typeof currentAccount> } | null = null;
const changed = createSignal();
const setWorking = (next: typeof working) => {
  working = next;
  changed.notify();
};
export const currentWork = () => working;

/** 画面に出すアカウントと、進めている操作（なければ null）。処理中は、終えるまで、始めたときのアカウントを出し続ける。 */
export function useAccountWork() {
  const current = useAccount();
  const work = useSyncExternalStore(changed.subscribe, currentWork);
  return work ?? { operation: null, account: current };
}

/** 処理を 1 つ進め、終えたことか失敗を知らせる。ほかの処理が進んでいれば、何もしない。work が false を返したら、利用者がやめたか、結果を知らせてあるので、ここでは知らせない。 */
export async function run(operation: Operation, work: () => Promise<boolean | void>, done: string, failure: [title: string, message: string]) {
  if (working) return;
  // 名前を打っているあいだは、届いた記録を取り込めない。
  Keyboard.dismiss();
  setWorking({ operation, account: currentAccount() });
  try {
    if (await work() !== false) succeeded(done);
  } catch (cause) {
    failed(...failure, cause);
  } finally {
    setWorking(null);
  }
}
