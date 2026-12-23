import { createTestDb } from '../../db/testing';
import { createRepository, type Repository } from '../../db/repository';
import type { Brew, Invite } from '../../domain/types';
import { qrCode } from '../../logic/qr';
import { inviteUrl, issueInvite, liveInvite, receiveInvite, SITE_URL } from './invite';

const json = (body: unknown, status: number) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const token = 'T'.repeat(43);
const invite: Invite = { id: 'a'.repeat(64), url: `${SITE_URL}i#${token}`, key: 'secret-key', expiresAt: 10_000, receivedAt: 0 };
const now = 5_000;
const answer = { id: 'b'.repeat(64), name: 'ゆい', taste: { strength: -1, bias: 1 }, notes: '香りがいい', answeredAt: 4_000 };
const answers = (...items: unknown[]) => json({ expiresAt: 10_000, answers: items }, 200);

let repo: Repository;
let brew: Brew;
beforeEach(async () => {
  repo = createRepository(await createTestDb());
  const created = await repo.createBrew({
    beanId: null, startedAt: 1, durationSec: 150, beanWeight: 15, waterWeight: 250, grind: null, waterTemp: 92, pours: [], notes: 'メモ',
  });
  brew = await repo.saveInvite(created.id, invite);
});

describe('招待の発行', () => {
  const issued = { id: invite.id, url: invite.url, key: invite.key, expiresAt: invite.expiresAt };

  it('本文なしで発行し、まだ何も取り込んでいない招待を返す', async () => {
    const fetcher = jest.fn(async () => json(issued, 201));
    expect(await issueInvite(fetcher)).toEqual(invite);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(`${SITE_URL}api/invites`, { method: 'POST', headers: { 'Content-Length': '0' } });
  });

  it.each([
    ['201 以外', () => json(issued, 429)],
    ['JSON でない本文', () => new Response('x', { status: 201 })],
    ['id の形の誤り', () => json({ ...issued, id: 'x' }, 201)],
    ['鍵がない', () => json({ ...issued, key: undefined }, 201)],
    ['期限が数でない', () => json({ ...issued, expiresAt: '1' }, 201)],
    ['URL がほかの場所', () => json({ ...issued, url: `https://example.com/i#${token}` }, 201)],
    ['URL のトークンの形の誤り', () => json({ ...issued, url: `${SITE_URL}i#short` }, 201)],
  ])('%s は例外', async (_, respond) => {
    await expect(issueInvite(async () => respond())).rejects.toThrow('Invite issue');
  });
});

describe('回答の受け取り', () => {
  it('鍵を Authorization: Bearer で付けて受け取り、保存する', async () => {
    const fetcher = jest.fn(async () => answers(answer));
    const saved = await receiveInvite(brew, now, fetcher, repo.receiveAnswers);
    expect(fetcher).toHaveBeenCalledWith(`${SITE_URL}api/invites/${invite.id}`, { headers: { Authorization: `Bearer ${invite.key}` } });
    expect(saved).toEqual({
      ...brew, tastes: [{ personId: expect.any(Number), taste: answer.taste, notes: answer.notes }], invite: { ...invite, receivedAt: 4_000 },
    });
    expect(await repo.getBrew(brew.id)).toEqual(saved);
    expect((await repo.listPeople()).map(({ name }) => name)).toEqual(['', 'ゆい']);
  });

  it('回答がないか、取り込み済みの回答だけなら、保存しない', async () => {
    const receive = jest.fn();
    expect(await receiveInvite(brew, now, async () => answers(), receive)).toBeNull();
    expect(await receiveInvite({ ...brew, invite: { ...invite, receivedAt: 4_000 } }, now, async () => answers(answer), receive)).toBeNull();
    expect(receive).not.toHaveBeenCalled();
  });

  it('招待がないか、期限が切れていれば、通信しない', async () => {
    const fetcher = jest.fn();
    expect(await receiveInvite({ ...brew, invite: null }, now, fetcher, repo.receiveAnswers)).toBeNull();
    expect(await receiveInvite(brew, invite.expiresAt, fetcher, repo.receiveAnswers)).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    expect([liveInvite(brew, invite.expiresAt - 1), liveInvite(brew, invite.expiresAt), liveInvite({ ...brew, invite: null }, now)]).toEqual([invite, null, null]);
  });

  it.each<[string, () => Response | Promise<Response>]>([
    ['通信の例外', () => Promise.reject(new Error(`offline: ${SITE_URL}api/invites/${invite.id}`))],
    ['JSON でない本文', () => new Response(`{"key":"${invite.key}"`, { status: 200 })],
    ['期限内の 404', () => new Response(null, { status: 404 })],
    ['500', () => new Response(null, { status: 500 })],
    ['回答の並びがない', () => json({ expiresAt: 10_000 }, 200)],
    ['回答の id の形の誤り', () => answers({ ...answer, id: 'x' })],
    ['名前が空', () => answers({ ...answer, name: ' ' })],
    ['名前が 21 文字', () => answers({ ...answer, name: 'あ'.repeat(21) })],
    ['味わいが範囲外', () => answers({ ...answer, taste: { strength: 2, bias: 0 } })],
    ['メモが文字列でない', () => answers({ ...answer, notes: null })],
    ['メモが 501 文字', () => answers({ ...answer, notes: '😀'.repeat(501) })],
    ['書かれた時刻がない', () => answers({ ...answer, answeredAt: undefined })],
  ])('%s は例外で、記録を変えず、例外の文に URL・鍵・名前・メモを出さない', async (_, respond) => {
    const failure = await receiveInvite(brew, now, async () => respond(), repo.receiveAnswers).catch((cause: unknown) => cause);
    expect(failure).toBeInstanceOf(Error);
    const { message, stack } = failure as Error;
    for (const secret of [SITE_URL, invite.id, invite.key, 'ゆい', '香り', '😀']) expect(`${message}\n${stack}`).not.toContain(secret);
    expect(await repo.getBrew(brew.id)).toEqual(brew);
  });

  it('名前 20 文字とメモ 500 文字（コードポイント）まで受け取る', async () => {
    const saved = await receiveInvite(brew, now, async () => answers({ ...answer, name: ` ${'😀'.repeat(20)} `, notes: '😀'.repeat(500) }), repo.receiveAnswers);
    expect(saved?.tastes[0].notes).toBe('😀'.repeat(500));
  });
});

describe('相手に渡す URL', () => {
  const read = (url: string) => {
    const [path, hash] = url.split('#');
    const [shown, label] = hash.split('.');
    return { path, shown, label: label === undefined ? undefined : JSON.parse(Buffer.from(label, 'base64url').toString('utf8')) as unknown };
  };

  it('だれの、どの豆の一杯かを「#」のあとに添え、決めていないものは null にする', () => {
    expect(read(inviteUrl(invite, 'けんと', 'イルガチェフェ G1'))).toEqual({ path: `${SITE_URL}i`, shown: token, label: { by: 'けんと', bean: 'イルガチェフェ G1' } });
    expect(read(inviteUrl(invite, '', '豆 "A" 😀')).label).toEqual({ by: null, bean: '豆 "A" 😀' });
    expect(read(inviteUrl(invite, 'けんと', '')).label).toEqual({ by: 'けんと', bean: null });
    expect(inviteUrl(invite, '', '')).toBe(invite.url);
    expect(inviteUrl(invite, '>>>???', '～～～')).toMatch(/^[\x21-\x7e]+$/);
    expect(inviteUrl(invite, '>>>???', '～～～').split('.').at(-1)).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('自分の名前は 12 文字、豆の名前は 24 文字を超えたら末尾を「…」にし、いちばん長い URL も QR コードに入る', () => {
    expect(read(inviteUrl(invite, 'あ'.repeat(12), 'い'.repeat(24))).label).toEqual({ by: 'あ'.repeat(12), bean: 'い'.repeat(24) });
    const url = inviteUrl(invite, '😀'.repeat(13), '😀'.repeat(25));
    expect(read(url).label).toEqual({ by: `${'😀'.repeat(11)}…`, bean: `${'😀'.repeat(23)}…` });
    expect(() => qrCode(url)).not.toThrow();
  });
});
