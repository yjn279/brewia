import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { addRevokeListener } from 'expo-apple-authentication';
import * as SecureStore from 'expo-secure-store';
import { confirm, failed, inform } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import { isImportHeld, notifyImported, onImportReleased } from '@/components/imports';
import { onEdited, startSync, stopSync, sync, syncStatus, type Provider, type SyncStatus } from '@/db';
import { createQueue } from '@/db/db';
import { createSignal } from '@/logic/signal';
import { askApple, isAppleStopped } from './apple';
import { askGoogle } from './google';
import { deletionText } from './model';
import { endSession, exchange, Refused, removeAccount, startSession, type Refusal } from './server';

// ログインの状態と、同期のきっかけ。
// ログインしているのは、データベースがログイン中で、iPhone の鍵の保管場所に鍵があるとき。どちらかだけが残っていれば（アプリを入れ直した、バックアップから戻した）、ログインしていない状態にそろえる。

// 保管場所での鍵の名前。鍵はバックアップから別の iPhone へ移さない。ログアウトがほかの iPhone に及ばないように、1 台ずつ別の鍵でログインする。
const KEY_NAME = 'accountKey';
// Apple が付けた利用者の番号の名前。Apple でログインしているあいだだけ、鍵と同じ場所に置き、「Apple でサインイン」が止められていないかを iPhone に聞くのに使う。
const APPLE_USER_NAME = 'appleUser';
const HERE_ONLY = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const forget = () => Promise.all([KEY_NAME, APPLE_USER_NAME].map((name) => SecureStore.deleteItemAsync(name)));

// サーバーに断られたときの知らせ。
const NOTICES: Record<Refusal, [title: string, message: string]> = {
  signedOut: ['ログアウトしました', 'アカウントが削除されています。この iPhone の記録は残っています。'],
  outdated: ['アプリを更新してください', '新しい版の Brewia で書いた記録があるため、同期を止めました。この iPhone の記録は残っています。更新すると、続きから同期します。'],
  full: ['同期を止めました', 'サーバーに置ける量を超えました。この iPhone の記録は残っていますが、新しい記録はほかの iPhone に届きません。'],
};

// 取り込めない間に、取り込む記録が届いた。
class Held extends Error {}

let key: string | null = null;
// opened は、保管場所とデータベースを見て、ログインしているかどうかを決めたあと。
let opened = false;
// stopped は、断られて同期を止めているとき。アプリを開き直すか、ログインし直すまで止める。
let stopped = false;
// queued は、始まるのを待っている同期があるとき。receiving は、その同期で、送るものがなくても受け取りに行くとき。
let queued = false;
let receiving = false;
// postponed は、取り込みか知らせを、取り込めるようになるまで待たせているとき。
let postponed = false;
const inTurn = createQueue();

// 画面に出す、同期のようす。ログインしていなければ null。
let account: SyncStatus | null = null;
const changed = createSignal();
export const currentAccount = () => account;
export const useAccount = () => useSyncExternalStore(changed.subscribe, currentAccount);

async function refresh() {
  account = await syncStatus();
  changed.notify();
}

async function open() {
  if (await syncStatus() === null) await forget();
  else {
    key = await SecureStore.getItemAsync(KEY_NAME);
    if (key === null) await stopSync();
  }
  opened = true;
}

// この iPhone を、ログインしていない状態にする。記録は残る。鍵を消せなくても、次に開いたときに消す。
async function leave() {
  key = null;
  await stopSync();
  await refresh();
  await forget().catch((cause: unknown) => console.error('ログインの鍵を消せませんでした。', cause));
}

async function refuse(reason: Refusal) {
  if (reason === 'signedOut') await leave();
  else stopped = true;
  inform(...NOTICES[reason]);
}

async function syncWith(used: string) {
  let imported = false;
  try {
    await sync(async (request) => {
      const response = await exchange(used, request, fetch);
      if (!response.accepted) {
        if (isImportHeld()) throw new Held();
        imported = true;
      }
      return response;
    });
  } catch (cause) {
    if (cause instanceof Held || (cause instanceof Refused && isImportHeld())) postponed = true;
    else if (used !== key) return; // 待つ間にログアウトした
    else if (cause instanceof Refused) await refuse(cause.reason);
    else console.error('同期できませんでした。', cause);
  } finally {
    if (imported) notifyImported();
  }
}

/**
 * Apple でログインしていて、「Apple でサインイン」が止められていれば、ログアウトする。サーバーのアカウントも削除するかは、本人に選んでもらう。
 * expo-apple-authentication は、iPhone が状態を調べられなかったことを知らせず、そのとき「止められている」と答えることがありうるので、聞かずには削除しない。
 */
async function checkApple(): Promise<void> {
  if (account?.provider !== 'apple') return;
  try {
    const user = await SecureStore.getItemAsync(APPLE_USER_NAME);
    if (user === null) throw new Error('Apple が付けた利用者の番号がありません。');
    if (!await isAppleStopped(user)) return;
  } catch (cause) {
    console.error('「Apple でサインイン」が止められていないかを、確かめられませんでした。', cause);
    return;
  }
  if (key === null) return; // 待つ間にログアウトした
  if (isImportHeld()) {
    postponed = true;
    return;
  }
  const message = `「Apple でサインイン」が止められているため、ログアウトします。削除すると、${deletionText(account)}`;
  const deletes = await new Promise<boolean>((resolve) => confirm({
    title: 'アカウントも削除しますか？', message, cancel: 'ログアウト', onCancel: () => resolve(false), action: '削除する', onConfirm: () => resolve(true),
  }));
  if (!deletes) return signOut();
  try {
    if (await deleteAccount()) succeeded('アカウントを削除しました');
  } catch (cause) {
    failed('アカウントを削除できませんでした', 'ログインしたままです。通信の状態を確かめて、アプリを開き直してください。', cause);
  }
}

/**
 * ログインしていれば同期する。通信は 1 つずつ行い、始まるのを待っている同期があれば、それに任せる。
 * 通信できなければ、知らせずに「未送信」のまま残し、次のきっかけで送る。
 */
async function requestSync(): Promise<void> {
  receiving = true;
  await sendUnsent();
}

/** 送るものがあれば同期する。 */
async function sendUnsent(): Promise<void> {
  if (key === null || queued) return;
  queued = true;
  await inTurn(async () => {
    queued = false;
    await refresh();
    if (receiving) await checkApple();
    const wanted = receiving || (account !== null && account.unsent > 0);
    receiving = false;
    if (key === null || stopped || !wanted) return;
    await syncWith(key);
    await refresh();
  }).catch((cause: unknown) => console.error('同期できませんでした。', cause));
}

async function wake() {
  try {
    if (!opened) await open();
  } catch (cause) {
    console.error('ログインの状態を読めませんでした。', cause);
  }
  await requestSync();
}

/**
 * 同期のきっかけを受け取り始める。アプリを開いたとき、前面に戻ったとき、記録を書き換えたとき、待たせていた取り込みができるようになったとき、「Apple でサインイン」が止められたとき。
 * 返す関数でやめる。
 */
export function keepSynced(): () => void {
  void wake();
  const subscription = AppState.addEventListener('change', (next) => { if (next === 'active') void wake(); });
  const stopEdited = onEdited(() => { void sendUnsent(); });
  const stopReleased = onImportReleased(() => {
    if (!postponed) return;
    postponed = false;
    void requestSync();
  });
  const revocation = addRevokeListener(() => { void requestSync(); });
  return () => {
    subscription.remove();
    revocation.remove();
    stopEdited();
    stopReleased();
  };
}

/** provider でログインし、初めての同期まで行う。利用者がやめたら false。同期だけができなかったときは、ログインしたままにする。 */
export async function signIn(provider: Provider): Promise<boolean> {
  const { grant, user } = provider === 'apple' ? await askApple() : { grant: await askGoogle(), user: null };
  if (grant === null) return false;
  const issued = await startSession(grant, fetch);
  await SecureStore.setItemAsync(KEY_NAME, issued, HERE_ONLY);
  if (user !== null) await SecureStore.setItemAsync(APPLE_USER_NAME, user, HERE_ONLY);
  await startSync(provider);
  key = issued;
  stopped = false;
  await requestSync();
  return true;
}

/** ログアウトする。記録は残る。サーバーで鍵を無効にすることは待たず、電波がなくても終える。 */
export async function signOut(): Promise<void> {
  const used = key;
  if (used === null) return;
  await leave();
  endSession(used, fetch).catch((cause: unknown) => console.error('サーバーで鍵を無効にできませんでした。', cause));
}

/**
 * アカウントを削除して、ログアウトする。サーバーが受け付けなければ、何も変えずに例外にする。
 * もうほかの iPhone で削除されていれば、そのことを知らせて false を返す。
 */
export async function deleteAccount(): Promise<boolean> {
  const used = key;
  if (used === null) throw new Error('ログインしていません。');
  // 待つ間の同期が断られても、ほかの iPhone で削除されたと取り違えない
  key = null;
  try {
    await removeAccount(used, fetch);
  } catch (cause) {
    key = used;
    if (!(cause instanceof Refused)) throw cause;
    await refuse(cause.reason);
    return false;
  }
  await leave();
  return true;
}
