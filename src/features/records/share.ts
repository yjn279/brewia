// 味わいの入力を頼む受け渡し口との通信と、届いた味わいの取り込み。ゲストの名前はサーバーへ送らない。
import { GUEST_NOTES_MAX_LENGTH, type Brew, type Guest, type GuestShare, type Taste } from '../../domain/types';

/** 受け渡し口のある場所。 */
export const SHARE_ORIGIN = 'https://brewia.yjn279.workers.dev';

/** 通信。fetch と同じ形で、テストでは差し替える。 */
export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

/** 発行した受け渡し口。url は相手に送る入力の URL で、端末には残さない。 */
export type IssuedShare = GuestShare & { url: string };

/** 届いた内容。未着は null。 */
export type ShareAnswer = { taste: Taste; notes: string } | null;

/** ゲストの状態。入力待ち・期限切れ・普通のゲスト。 */
export type GuestState = 'waiting' | 'expired' | 'plain';

/** 届いた内容を、受け渡し口の id が一致するゲストに入れて保存する。保存後の抽出を返す。 */
export type ReceiveGuest = (brewId: number, shareId: string, taste: Taste, notes: string) => Promise<Brew>;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isTasteValue = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= -1 && (value as number) <= 1;

/**
 * 通信して、決まった状態のときだけ本文を JSON で読む。失敗は、URL・鍵・本文を含まない決まった文と状態の番号だけの例外にする
 * （例外はそのままログに残るため）。
 */
async function send(fetcher: Fetcher, url: string, init: RequestInit, status: number, what: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetcher(url, init);
  } catch {
    throw new Error(`${what} request failed`);
  }
  if (response.status !== status) throw new Error(`${what} failed with status ${response.status}`);
  try {
    return await response.json();
  } catch {
    throw new Error(`${what} returned a body that is not JSON`);
  }
}

/** 受け渡し口を発行する。本文は送らない。201 で決まった形のときだけ返し、それ以外は例外。 */
export async function issueShare(fetcher: Fetcher): Promise<IssuedShare> {
  const body = await send(fetcher, `${SHARE_ORIGIN}/api/requests`, { method: 'POST', headers: { 'Content-Length': '0' } }, 201, 'Share issue');
  if (
    !isRecord(body) ||
    typeof body.id !== 'string' ||
    !/^[0-9a-f]{64}$/.test(body.id) ||
    typeof body.key !== 'string' ||
    body.key === '' ||
    typeof body.url !== 'string' ||
    !body.url.startsWith(`${SHARE_ORIGIN}/`) ||
    !(Number.isSafeInteger(body.expiresAt) && (body.expiresAt as number) > 0)
  ) {
    throw new Error('Share issue returned an unexpected body');
  }
  return { id: body.id, key: body.key, expiresAt: body.expiresAt as number, url: body.url };
}

/** 受け渡し口に届いた内容を受け取る。200 の決まった形のときだけ返し、それ以外の状態や形の誤りは例外。 */
export async function fetchShareAnswer(share: GuestShare, fetcher: Fetcher): Promise<ShareAnswer> {
  const body = await send(fetcher, `${SHARE_ORIGIN}/api/requests/${share.id}`, { headers: { Authorization: `Bearer ${share.key}` } }, 200, 'Share receive');
  if (!isRecord(body) || !('answer' in body)) throw new Error('Share receive returned an unexpected body');
  const { answer } = body;
  if (answer === null) return null;
  if (
    !isRecord(answer) ||
    !isRecord(answer.taste) ||
    !isTasteValue(answer.taste.strength) ||
    !isTasteValue(answer.taste.bias) ||
    typeof answer.notes !== 'string' ||
    [...answer.notes].length > GUEST_NOTES_MAX_LENGTH
  ) {
    throw new Error('Share receive returned an unexpected answer');
  }
  return { taste: { strength: answer.taste.strength, bias: answer.taste.bias }, notes: answer.notes };
}

/** 受け渡し口があり期限前なら入力待ち、期限を過ぎていれば期限切れ、受け渡し口がなければ普通のゲスト。 */
export function guestState(guest: Guest, now: number): GuestState {
  if (guest.share === undefined) return 'plain';
  return now < guest.share.expiresAt ? 'waiting' : 'expired';
}

/**
 * 保存済みの抽出の入力待ちのゲストだけを受け取りに行き、届いた人だけを保存して、保存後の抽出を返す。
 * 期限切れと普通のゲストには通信しない。ゲストごとの失敗は記録を変えずに残し、ほかの人の取り込みを続ける。
 */
export async function receiveShares(brew: Brew, now: number, fetcher: Fetcher, receive: ReceiveGuest): Promise<Brew> {
  const shares = brew.guests.flatMap((guest) => (guestState(guest, now) === 'waiting' && guest.share ? [guest.share] : []));
  const answers = await Promise.all(
    shares.map((share) =>
      fetchShareAnswer(share, fetcher).catch((error: unknown) => {
        console.error('Share receive failed', error);
        return null;
      }),
    ),
  );
  let latest = brew;
  for (const [index, answer] of answers.entries()) {
    if (answer === null) continue;
    try {
      latest = await receive(brew.id, shares[index].id, answer.taste, answer.notes);
    } catch (error) {
      console.error('Share answer save failed', error);
    }
  }
  return latest;
}
