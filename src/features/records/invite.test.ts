import { createTestDb } from '../../db/testing';
import { createRepository, type Repository } from '../../db/repository';
import type { Brew, Invite } from '../../domain/types';
import { qrCode } from '../../logic/qr';
import { inviteUrl, issueInvite, liveInvites, receiveInvite, revokeInvite, SITE_URL, type Fetcher } from './invite';

const json = (body: unknown, status: number) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const token = 'T'.repeat(43);
const invite: Invite = { personId: 2, id: 'a'.repeat(64), url: `${SITE_URL}i#${token}`, key: 'secret-key', expiresAt: 10_000, receivedAt: 0 };
const answer = { taste: { strength: -1, bias: 1 }, notes: '香りがいい', answeredAt: 4_000 };
const answered = (value: unknown) => json({ answer: value }, 200);
const signal = expect.any(AbortSignal) as AbortSignal;

let repo: Repository;
let brew: Brew;
beforeEach(async () => {
  repo = createRepository(await createTestDb());
  await repo.createPerson('ゆい');
  const created = await repo.createBrew({
    beanId: null, startedAt: 1, durationSec: 150, beanWeight: 15, waterWeight: 250, grind: null, waterTemp: 92, pours: [], notes: 'メモ',
  });
  brew = await repo.saveInvite(created.id, invite);
});

describe('招待の発行', () => {
  const issued = { id: invite.id, url: invite.url, key: invite.key, expiresAt: invite.expiresAt };

  it('だれの招待かを送らずに発行し、その人の、まだ何も取り込んでいない招待を返す', async () => {
    const fetcher = jest.fn(async () => json(issued, 201));
    expect(await issueInvite(2, fetcher)).toEqual(invite);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(`${SITE_URL}api/invitations`, { method: 'POST', headers: { 'Content-Length': '0' }, signal });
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
    await expect(issueInvite(2, async () => respond())).rejects.toThrow('Invite issue');
  });
});

describe('招待の取り消し', () => {
  it.each([['消した', 204], ['もうサーバーにない', 404]])('鍵を付けて消しに行き、%s（%s）なら終える', async (_, status) => {
    const fetcher = jest.fn(async () => new Response(null, { status }));
    await revokeInvite(invite, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(`${SITE_URL}api/invitations/${invite.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${invite.key}` }, signal });
  });

  it.each<[string, () => Response | Promise<Response>]>([
    ['通信の例外', () => Promise.reject(new Error(`offline: ${SITE_URL}api/invitations/${invite.id}`))],
    ['500', () => new Response(null, { status: 500 })],
    ['429', () => new Response(null, { status: 429 })],
    ['200', () => new Response('x', { status: 200 })],
  ])('%s は例外で、例外の文に URL と鍵を出さない', async (_, respond) => {
    const failure = await revokeInvite(invite, async () => respond()).catch((cause: unknown) => cause);
    expect(failure).toBeInstanceOf(Error);
    const { message, stack } = failure as Error;
    expect(message).toContain('Invite cancel');
    for (const secret of [SITE_URL, invite.id, invite.key]) expect(`${message}\n${stack}`).not.toContain(secret);
  });
});

describe('回答の受け取り', () => {
  it('鍵を Authorization: Bearer で付けて受け取り、招待を渡した人の味わいとメモにする', async () => {
    const fetcher = jest.fn(async () => answered(answer));
    expect(await receiveInvite(invite, fetcher, repo.receiveAnswer)).toBe(true);
    expect(fetcher).toHaveBeenCalledWith(`${SITE_URL}api/invitations/${invite.id}`, { method: 'GET', headers: { Authorization: `Bearer ${invite.key}` }, signal });
    expect(await repo.getBrew(brew.id)).toEqual({
      ...brew, tastes: [{ personId: invite.personId, taste: answer.taste, notes: answer.notes }], invites: [{ ...invite, receivedAt: 4_000 }],
    });
  });

  it('回答がないか、取り込み済みの回答なら、保存しない。書き直しなら保存する', async () => {
    const save = jest.fn();
    expect(await receiveInvite(invite, async () => answered(null), save)).toBe(false);
    expect(await receiveInvite({ ...invite, receivedAt: 4_000 }, async () => answered(answer), save)).toBe(false);
    expect(save).not.toHaveBeenCalled();
    expect(await receiveInvite({ ...invite, receivedAt: 3_999 }, async () => answered(answer), save)).toBe(true);
    expect(save).toHaveBeenCalledWith(invite.id, answer);
  });

  it('受け取りに行くのは、期限内の招待だけ', () => {
    const later = { ...invite, personId: 3, expiresAt: 20_000 };
    const both = { ...brew, invites: [invite, later] };
    expect([9_999, 10_000, 20_000].map((now) => liveInvites(both, now))).toEqual([[invite, later], [later], []]);
  });

  it.each<[string, () => Response | Promise<Response>]>([
    ['通信の例外', () => Promise.reject(new Error(`offline: ${SITE_URL}api/invitations/${invite.id}`))],
    ['JSON でない本文', () => new Response(`{"key":"${invite.key}"`, { status: 200 })],
    ['期限内の 404', () => new Response(null, { status: 404 })],
    ['500', () => new Response(null, { status: 500 })],
    ['回答の項目がない', () => json({}, 200)],
    ['味わいがない', () => answered({ ...answer, taste: null })],
    ['味わいが範囲外', () => answered({ ...answer, taste: { strength: 2, bias: 0 } })],
    ['メモが文字列でない', () => answered({ ...answer, notes: null })],
    ['メモが 501 文字', () => answered({ ...answer, notes: '😀'.repeat(501) })],
    ['書かれた時刻がない', () => answered({ ...answer, answeredAt: undefined })],
  ])('%s は例外で、記録を変えず、例外の文に URL・鍵・メモを出さない', async (_, respond) => {
    const failure = await receiveInvite(invite, async () => respond(), repo.receiveAnswer).catch((cause: unknown) => cause);
    expect(failure).toBeInstanceOf(Error);
    const { message, stack } = failure as Error;
    for (const secret of [SITE_URL, invite.id, invite.key, '香り', '😀']) expect(`${message}\n${stack}`).not.toContain(secret);
    expect(await repo.getBrew(brew.id)).toEqual(brew);
  });

  it('メモは 500 文字（コードポイント）まで受け取る', async () => {
    await receiveInvite(invite, async () => answered({ ...answer, notes: '😀'.repeat(500) }), repo.receiveAnswer);
    expect((await repo.getBrew(brew.id))?.tastes[0].notes).toBe('😀'.repeat(500));
  });
});

describe('通信の時間の上限', () => {
  const works: [string, (fetcher: Fetcher) => Promise<unknown>, number][] = [
    ['作る', (fetcher) => issueInvite(2, fetcher), 201], ['取り消す', (fetcher) => revokeInvite(invite, fetcher), 204], ['受け取る', (fetcher) => receiveInvite(invite, fetcher, repo.receiveAnswer), 200],
  ];
  let limit: AbortController;
  let timeout: jest.SpyInstance;
  beforeEach(() => {
    limit = new AbortController();
    timeout = jest.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
  });
  afterEach(() => timeout.mockRestore());
  /** 打ち切られるまで終わらない処理。 */
  const endless = (signal?: AbortSignal | null) => new Promise<never>((_, reject) => { signal?.addEventListener('abort', () => reject(signal.reason)); });

  it.each(works)('%sときに応答が来なければ、10 秒で打ち切って例外にし、URL と鍵を出さず、記録を変えない', async (_, work) => {
    const result = work(async (__, init) => endless(init?.signal)).catch((cause: unknown) => cause);
    expect(timeout.mock.calls).toEqual([[10_000]]);
    limit.abort(new Error(`${SITE_URL}${invite.id}${invite.key}`));
    const failure = await result;
    expect(failure).toBeInstanceOf(Error);
    const { message, stack } = failure as Error;
    expect(message).toMatch(/^Invite \w+ request failed$/);
    for (const secret of [SITE_URL, invite.id, invite.key]) expect(stack).not.toContain(secret);
    expect(await repo.getBrew(brew.id)).toEqual(brew);
  });

  it.each(works.filter(([, , status]) => status !== 204))('%sときに本文が途中で止まっても、打ち切って例外にする', async (_, work, status) => {
    const stopped = (signal?: AbortSignal | null) => { const read = endless(signal); limit.abort(); return read; };
    const result = work(async (__, init) => Object.assign(new Response(null, { status }), { json: () => stopped(init?.signal) }));
    await expect(result).rejects.toThrow(/^Invite \w+ returned a body/);
    expect(await repo.getBrew(brew.id)).toEqual(brew);
  });
});

describe('相手に渡す URL', () => {
  const read = (url: string) => {
    const [path, hash] = url.split('#');
    const [shown, note] = hash.split('.');
    return { path, shown, note: JSON.parse(Buffer.from(note, 'base64url').toString('utf8')) as unknown };
  };

  it('だれの、どの豆の一杯を、だれに書いてもらうかを「#」のあとに添え、決めていないものは null にする', () => {
    expect(read(inviteUrl(invite, { by: 'けんと', bean: 'イルガチェフェ G1', to: 'ゆい' }))).toEqual({
      path: `${SITE_URL}i`, shown: token, note: { by: 'けんと', bean: 'イルガチェフェ G1', to: 'ゆい' },
    });
    expect(read(inviteUrl(invite, { by: '', bean: '豆 "A" 😀', to: 'ゆい' })).note).toEqual({ by: null, bean: '豆 "A" 😀', to: 'ゆい' });
    expect(read(inviteUrl(invite, { by: '', bean: '', to: 'ゆい' })).note).toEqual({ by: null, bean: null, to: 'ゆい' });
    expect(inviteUrl(invite, { by: '>>>???', bean: '～～～', to: '???>>>' }).split('.').at(-1)).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('人の名前は 12 文字、豆の名前は 24 文字を超えたら末尾を「…」にし、いちばん長い URL も QR コードに入る', () => {
    const longest = { by: 'あ'.repeat(12), bean: 'い'.repeat(24), to: 'う'.repeat(12) };
    expect(read(inviteUrl(invite, longest)).note).toEqual(longest);
    const url = inviteUrl(invite, { by: '😀'.repeat(13), bean: '😀'.repeat(25), to: '😀'.repeat(13) });
    expect(read(url).note).toEqual({ by: `${'😀'.repeat(11)}…`, bean: `${'😀'.repeat(23)}…`, to: `${'😀'.repeat(11)}…` });
    expect(() => qrCode(url)).not.toThrow();
  });
});
