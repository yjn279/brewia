// 一緒に飲んだ人が味わいを書けるページへの招待の発行と、届いた回答の受け取り。サーバーへ送るのは、招待の id と鍵だけ。
import { ANSWER_NOTES_MAX_LENGTH, type Brew, type Invite, type InviteAnswer } from '../../domain/types';

/** 公開ページと、招待のサーバーのある場所。 */
export const SITE_URL = 'https://brewia.yjn279.workers.dev/';

/** 通信。fetch と同じ形で、テストでは差し替える。 */
export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

const NAME_MAX_LENGTH = 20;
/** URL に添える、自分の名前と豆の名前の長さの上限。長いと QR コードのますが細かくなって読み取りにくい。 */
const BY_MAX_LENGTH = 12;
const BEAN_MAX_LENGTH = 24;

const lengthOf = (text: string) => [...text].length;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isTasteValue = (value: unknown): value is number => Number.isInteger(value) && Math.abs(value as number) <= 1;
const isTime = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;
const isId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

/**
 * 通信して、決まった状態のときだけ本文を JSON で読む。失敗は、URL・鍵・本文を含まない決まった文と状態の番号だけの例外にする
 * （例外はそのままログに残るため）。
 */
async function send(fetcher: Fetcher, path: string, init: RequestInit, status: number, what: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetcher(`${SITE_URL}${path}`, init);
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

/** 招待を発行する。本文は送らない。201 で決まった形のときだけ返し、それ以外は例外。 */
export async function issueInvite(fetcher: Fetcher): Promise<Invite> {
  const body = await send(fetcher, 'api/invites', { method: 'POST', headers: { 'Content-Length': '0' } }, 201, 'Invite issue');
  if (
    !isRecord(body) || !isId(body.id) || typeof body.key !== 'string' || body.key === '' || !isTime(body.expiresAt) ||
    typeof body.url !== 'string' || !body.url.startsWith(`${SITE_URL}i#`) || !/^[A-Za-z0-9_-]{43}$/.test(body.url.slice(`${SITE_URL}i#`.length))
  ) {
    throw new Error('Invite issue returned an unexpected body');
  }
  return { id: body.id, url: body.url, key: body.key, expiresAt: body.expiresAt, receivedAt: 0 };
}

function answerOf(value: unknown): InviteAnswer {
  if (
    !isRecord(value) || !isId(value.id) || !isTime(value.answeredAt) ||
    typeof value.name !== 'string' || value.name.trim() === '' || lengthOf(value.name.trim()) > NAME_MAX_LENGTH ||
    !isRecord(value.taste) || !isTasteValue(value.taste.strength) || !isTasteValue(value.taste.bias) ||
    typeof value.notes !== 'string' || lengthOf(value.notes) > ANSWER_NOTES_MAX_LENGTH
  ) {
    throw new Error('Invite receive returned an unexpected answer');
  }
  return { id: value.id, name: value.name, taste: { strength: value.taste.strength, bias: value.taste.bias }, notes: value.notes, answeredAt: value.answeredAt };
}

/** その抽出の、期限内の招待。なければ null。 */
export const liveInvite = (brew: Brew, now: number): Invite | null => (brew.invite !== null && now < brew.invite.expiresAt ? brew.invite : null);

/**
 * 期限内の招待があれば回答を受け取りに行き、まだ取り込んでいないものを receive で保存して、保存後の抽出を返す。
 * 新しい回答がなければ null。通信の失敗と、決まった形でない応答は例外で、記録は変えない。
 */
export async function receiveInvite(
  brew: Brew, now: number, fetcher: Fetcher, receive: (id: number, inviteId: string, answers: readonly InviteAnswer[]) => Promise<Brew>,
): Promise<Brew | null> {
  const invite = liveInvite(brew, now);
  if (invite === null) return null;
  const body = await send(fetcher, `api/invites/${invite.id}`, { headers: { Authorization: `Bearer ${invite.key}` } }, 200, 'Invite receive');
  if (!isRecord(body) || !Array.isArray(body.answers)) throw new Error('Invite receive returned an unexpected body');
  const answers = body.answers.map(answerOf);
  return answers.some((answer) => answer.answeredAt > invite.receivedAt) ? receive(brew.id, invite.id, answers) : null;
}

/** 文字列を UTF-8 の base64url にする。 */
const base64url = (text: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

/**
 * 相手に渡す URL。だれの（by）どの豆（bean）の一杯かを「#」のあとに添える。長い名前は末尾を「…」にし、どちらもなければ添えない。
 * 「#」のあとはサーバーに送られず、開いたページだけが読む。
 */
export function inviteUrl(invite: Invite, by: string, bean: string): string {
  if (by === '' && bean === '') return invite.url;
  const label = (text: string, max: number) => {
    if (text === '') return null;
    return lengthOf(text) <= max ? text : `${[...text].slice(0, max - 1).join('')}…`;
  };
  return `${invite.url}.${base64url(JSON.stringify({ by: label(by, BY_MAX_LENGTH), bean: label(bean, BEAN_MAX_LENGTH) }))}`;
}
