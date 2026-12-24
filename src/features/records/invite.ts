// 一緒に飲んだ人が味わいを書けるページへの招待の発行と取り消し、届いた回答の受け取り。サーバーへ送るのは、招待の id と鍵だけ。
import { ANSWER_NOTES_MAX_LENGTH, type Bean, type Brew, type Invite, type InviteAnswer } from '../../domain/types';

/** 公開ページと、招待のサーバーのある場所。画面のテスト（e2e/run.sh）は、ビルドのときに手元の偽のサーバーへ替える。 */
export const SITE_URL = process.env.EXPO_PUBLIC_SITE_URL ?? 'https://brewia.yjn279.workers.dev/';

/** 通信。fetch と同じ形で、テストでは差し替える。 */
export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

/** 通信を待つ長さの上限（ミリ秒）。 */
const TIME_LIMIT = 10_000;

/** URL に添える、自分の名前、豆の名前、ロースターの長さの上限。長いと QR コードのますが細かくなって読み取りにくい。 */
const BY_MAX_LENGTH = 12;
const BEAN_MAX_LENGTH = 24;
const SHOP_MAX_LENGTH = 20;

const lengthOf = (text: string) => [...text].length;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isTasteValue = (value: unknown): value is number => Number.isInteger(value) && Math.abs(value as number) <= 1;
const isTime = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

/**
 * 通信して、応答が決まった状態のどれかのときだけ返す。TIME_LIMIT までに本文を読み終えなければ、打ち切って失敗にする。失敗は、URL・鍵・本文を含まない決まった文と状態の番号だけの例外にする
 * （例外はそのままログに残るため）。
 */
async function send(fetcher: Fetcher, path: string, init: RequestInit, statuses: readonly number[], what: string): Promise<Response> {
  let response: Response;
  try {
    response = await fetcher(`${SITE_URL}${path}`, { ...init, signal: AbortSignal.timeout(TIME_LIMIT) });
  } catch {
    throw new Error(`${what} request failed`);
  }
  if (!statuses.includes(response.status)) throw new Error(`${what} failed with status ${response.status}`);
  return response;
}

/** 本文を JSON で読む。失敗の例外に本文を含めない。 */
async function jsonOf(response: Response, what: string): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new Error(`${what} returned a body that could not be read as JSON`);
  }
}

/** 招待を発行する。だれの招待かも送らない。201 で決まった形のときだけ返し、それ以外は例外。 */
export async function issueInvite(personId: number, fetcher: Fetcher): Promise<Invite> {
  const body = await jsonOf(await send(fetcher, 'api/invitations', { method: 'POST', headers: { 'Content-Length': '0' } }, [201], 'Invite issue'), 'Invite issue');
  if (
    !isRecord(body) || typeof body.id !== 'string' || !/^[0-9a-f]{64}$/.test(body.id) || typeof body.key !== 'string' || body.key === '' || !isTime(body.expiresAt) ||
    typeof body.url !== 'string' || !body.url.startsWith(`${SITE_URL}i#`) || !/^[A-Za-z0-9_-]{43}$/.test(body.url.slice(`${SITE_URL}i#`.length))
  ) {
    throw new Error('Invite issue returned an unexpected body');
  }
  return { personId, id: body.id, url: body.url, key: body.key, expiresAt: body.expiresAt, receivedAt: 0 };
}

/** アプリだけが知っている鍵で、その招待を読むか取り消す。 */
const manage = (fetcher: Fetcher, { id, key }: Invite, method: 'GET' | 'DELETE', statuses: readonly number[], what: string) =>
  send(fetcher, `api/invitations/${id}`, { method, headers: { Authorization: `Bearer ${key}` } }, statuses, what);

/** 招待を取り消し、サーバーの中身を消す。もうサーバーになければ（404）、消えているのでそのまま終える。それ以外の失敗は例外で、打ち切ったときは消えたかどうか分からない。 */
export async function revokeInvite(invite: Invite, fetcher: Fetcher): Promise<void> {
  await manage(fetcher, invite, 'DELETE', [204, 404], 'Invite cancel');
}

function answerOf(value: unknown): InviteAnswer {
  if (
    !isRecord(value) || !isTime(value.answeredAt) ||
    !isRecord(value.taste) || !isTasteValue(value.taste.strength) || !isTasteValue(value.taste.bias) ||
    typeof value.notes !== 'string' || lengthOf(value.notes) > ANSWER_NOTES_MAX_LENGTH
  ) {
    throw new Error('Invite receive returned an unexpected answer');
  }
  return { taste: { strength: value.taste.strength, bias: value.taste.bias }, notes: value.notes, answeredAt: value.answeredAt };
}

/** その抽出の、期限内の招待。 */
export const liveInvites = (brew: Brew, now: number): Invite[] => brew.invites.filter(({ expiresAt }) => now < expiresAt);

/** まだ回答が届いていない招待か。 */
export const isWaiting = (invite: Invite) => invite.receivedAt === 0;

/**
 * 招待の回答を受け取りに行き、まだ取り込んでいなければ save で保存する。保存したら true、新しい回答がなければ false。
 * 通信の失敗と、決まった形でない応答は例外で、記録は変えない。
 */
export async function receiveInvite(invite: Invite, fetcher: Fetcher, save: (inviteId: string, answer: InviteAnswer) => Promise<void>): Promise<boolean> {
  const body = await jsonOf(await manage(fetcher, invite, 'GET', [200], 'Invite receive'), 'Invite receive');
  if (!isRecord(body) || body.answer === undefined) throw new Error('Invite receive returned an unexpected body');
  if (body.answer === null) return false;
  const answer = answerOf(body.answer);
  if (answer.answeredAt <= invite.receivedAt) return false;
  await save(invite.id, answer);
  return true;
}

/** 文字列を UTF-8 の base64url にする。 */
const base64url = (text: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

/**
 * 相手に渡す URL。飲んだ相手（自分の名前 by）と、いつ（開始時刻 startedAt）、どの豆（bean）を飲んだかを「#」のあとに添える。長い名前は末尾を「…」にし、決めていないものは添えない。
 * 「#」のあとはサーバーに送られず、開いたページだけが読む。
 */
export function inviteUrl(invite: Invite, { by, bean, startedAt }: { by: string; bean: Bean | null; startedAt: number }): string {
  const label = (text: string | undefined, max: number) => {
    if (!text) return undefined;
    return lengthOf(text) <= max ? text : `${[...text].slice(0, max - 1).join('')}…`;
  };
  const date = new Date(startedAt);
  const note = {
    by: label(by, BY_MAX_LENGTH), bean: label(bean?.name, BEAN_MAX_LENGTH), on: (date.getFullYear() * 100 + date.getMonth() + 1) * 100 + date.getDate(),
    from: bean?.country ?? undefined, shop: label(bean?.roaster, SHOP_MAX_LENGTH), roast: bean?.roast ?? undefined,
  };
  return `${invite.url}.${base64url(JSON.stringify(note))}`;
}
