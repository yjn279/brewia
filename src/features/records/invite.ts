// 一緒に飲んだ人が味わいを書けるページへの招待の発行と、届いた回答の受け取り。サーバーへ送るのは、招待の id と鍵だけ。
import { ANSWER_NOTES_MAX_LENGTH, type Brew, type Invite, type InviteAnswer } from '../../domain/types';

/** 公開ページと、招待のサーバーのある場所。 */
export const SITE_URL = 'https://brewia.yjn279.workers.dev/';

/** 通信。fetch と同じ形で、テストでは差し替える。 */
export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

/** URL に添える、人の名前と豆の名前の長さの上限。長いと QR コードのますが細かくなって読み取りにくい。 */
const NAME_MAX_LENGTH = 12;
const BEAN_MAX_LENGTH = 24;

const lengthOf = (text: string) => [...text].length;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isTasteValue = (value: unknown): value is number => Number.isInteger(value) && Math.abs(value as number) <= 1;
const isTime = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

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

/** 招待を発行する。だれの招待かも送らない。201 で決まった形のときだけ返し、それ以外は例外。 */
export async function issueInvite(personId: number, fetcher: Fetcher): Promise<Invite> {
  const body = await send(fetcher, 'api/invitations', { method: 'POST', headers: { 'Content-Length': '0' } }, 201, 'Invite issue');
  if (
    !isRecord(body) || typeof body.id !== 'string' || !/^[0-9a-f]{64}$/.test(body.id) || typeof body.key !== 'string' || body.key === '' || !isTime(body.expiresAt) ||
    typeof body.url !== 'string' || !body.url.startsWith(`${SITE_URL}i#`) || !/^[A-Za-z0-9_-]{43}$/.test(body.url.slice(`${SITE_URL}i#`.length))
  ) {
    throw new Error('Invite issue returned an unexpected body');
  }
  return { personId, id: body.id, url: body.url, key: body.key, expiresAt: body.expiresAt, receivedAt: 0 };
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
  const body = await send(fetcher, `api/invitations/${invite.id}`, { headers: { Authorization: `Bearer ${invite.key}` } }, 200, 'Invite receive');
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
 * 相手に渡す URL。だれの（by）どの豆（bean）の一杯を、だれに（to）書いてもらうかを「#」のあとに添える。長い名前は末尾を「…」にし、決めていないものは null にする。
 * 「#」のあとはサーバーに送られず、開いたページだけが読む。
 */
export function inviteUrl(invite: Invite, { by, bean, to }: { by: string; bean: string; to: string }): string {
  const label = (text: string, max: number) => {
    if (text === '') return null;
    return lengthOf(text) <= max ? text : `${[...text].slice(0, max - 1).join('')}…`;
  };
  return `${invite.url}.${base64url(JSON.stringify({ by: label(by, NAME_MAX_LENGTH), bean: label(bean, BEAN_MAX_LENGTH), to: label(to, NAME_MAX_LENGTH) }))}`;
}
