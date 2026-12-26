// ログインと同期の受け口（worker/）との通信。
import type { SyncRequest, SyncResponse } from '@/db';
import { isRecord, jsonOf, send, type Fetcher } from '@/server';

/** ログインの相手から受け取った、1 回だけ使える引換コード。Google では、それが本人のものだと確かめる値を添える。 */
export type AppleGrant = { provider: 'apple'; code: string };
export type GoogleGrant = { provider: 'google'; code: string; codeVerifier: string; redirectUri: string };

/** 同期を待つ長さの上限（ミリ秒）。初めての同期では、全件を 1 回で受け取るので長くする。 */
const SYNC_TIME_LIMIT = 60_000;

/** 待っても直らない断り。signedOut は、アカウントが消えていて鍵が使えない。outdated は、新しい版が書いた記録がある。full は、置き場がいっぱい。 */
const REFUSALS = { 401: 'signedOut', 409: 'outdated', 413: 'full' } as const;
export type Refusal = (typeof REFUSALS)[keyof typeof REFUSALS];
export class Refused extends Error {
  constructor(readonly reason: Refusal) { super(`Refused by the server: ${reason}`); }
}
const refusalOf = (response: Response) => REFUSALS[response.status as keyof typeof REFUSALS];

const withKey = (key: string) => ({ Authorization: `Bearer ${key}` });

/** 引換コードを渡してログインし、以後の通信に使う鍵を受け取る。 */
export async function startSession(grant: AppleGrant | GoogleGrant, fetcher: Fetcher): Promise<string> {
  const response = await send(fetcher, 'api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(grant) }, [200], 'Login');
  const body = await jsonOf(response, 'Login');
  if (!isRecord(body) || typeof body.key !== 'string' || !/^[0-9a-f]{64}\.[A-Za-z0-9_-]{43}$/.test(body.key)) throw new Error('Login returned an unexpected body');
  return body.key;
}

/** 鍵を無効にする。もう無効なら（401）、そのまま終える。 */
export async function endSession(key: string, fetcher: Fetcher): Promise<void> {
  await send(fetcher, 'api/session', { method: 'DELETE', headers: withKey(key) }, [204, 401], 'Logout');
}

/** 同期の 1 回のやり取り。 */
export async function exchange(key: string, request: SyncRequest, fetcher: Fetcher): Promise<SyncResponse> {
  const init = { method: 'POST', headers: { ...withKey(key), 'Content-Type': 'application/json' }, body: JSON.stringify(request) };
  const response = await send(fetcher, 'api/sync', init, [200, 401, 409, 413], 'Sync', SYNC_TIME_LIMIT);
  if (response.status !== 200) throw new Refused(refusalOf(response));
  const body = await jsonOf(response, 'Sync');
  if (!isRecord(body) || typeof body.accepted !== 'boolean' || !Number.isSafeInteger(body.cursor) || !Array.isArray(body.news) || !Array.isArray(body.links) || body.links.length === 0) throw new Error('Sync returned an unexpected body');
  return body as SyncResponse;
}

/** other の鍵のアカウントの相手を、key のアカウントに紐付け、other のアカウントを消す。先に、そこの記録を cursor まで受け取り、key のアカウントへ送り終えておく。 */
export async function addLink(key: string, other: string, cursor: number, fetcher: Fetcher): Promise<void> {
  const init = { method: 'POST', headers: { ...withKey(key), 'Content-Type': 'application/json' }, body: JSON.stringify({ key: other, cursor }) };
  const response = await send(fetcher, 'api/links', init, [204, 401], 'Link');
  if (response.status !== 204) throw new Refused(refusalOf(response));
}

/** target の相手（ログインの相手か、appleLinkOf の値）を外す。もう外れていれば、そのまま終える。最後の 1 つなら、外さずに false。 */
export async function removeLink(key: string, target: string, fetcher: Fetcher): Promise<boolean> {
  const response = await send(fetcher, `api/links/${target}`, { method: 'DELETE', headers: withKey(key) }, [204, 401, 409], 'Unlink');
  if (response.status === 401) throw new Refused(refusalOf(response));
  return response.status === 204;
}

/** アカウントを削除し、サーバーの記録をすべて消す。 */
export async function removeAccount(key: string, fetcher: Fetcher): Promise<void> {
  const response = await send(fetcher, 'api/account', { method: 'DELETE', headers: withKey(key) }, [204, 401], 'Account deletion');
  if (response.status !== 204) throw new Refused(refusalOf(response));
}
