import { createTestDb } from '../../db/testing';
import { createRepository, type Repository } from '../../db/repository';
import type { Brew } from '../../domain/types';
import { fetchShareAnswer, guestState, issueShare, receiveShares, SHARE_ORIGIN, type Fetcher } from './share';

const json = (body: unknown, status: number) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const waiting = { id: 'a'.repeat(64), key: 'key-a', expiresAt: 10_000 };
const other = { id: 'b'.repeat(64), key: 'key-b', expiresAt: 10_000 };
const expired = { id: 'c'.repeat(64), key: 'key-c', expiresAt: 1_000 };
const A = { name: 'ゲストA', taste: { strength: 0, bias: 0 } };
const now = 5_000;
const answered = (taste: { strength: unknown; bias: unknown }, notes: unknown) => ({ expiresAt: 10_000, answer: { taste, notes, answeredAt: 4_000 } });

let repo: Repository;
let errors: jest.SpyInstance;
beforeEach(async () => {
  repo = createRepository(await createTestDb());
  errors = jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => errors.mockRestore());

/** ゲスト A（普通）、B・C（入力待ち）、D（期限切れ）を持つ保存済みの抽出。 */
async function sharedBrew(): Promise<Brew> {
  const created = await repo.createBrew({
    beanId: null,
    startedAt: 1,
    durationSec: 150,
    beanWeight: 15,
    waterWeight: 250,
    grind: null,
    waterTemp: 92,
    pours: [],
    notes: 'メモ',
  });
  await repo.updateBrew(created.id, { ...created, taste: { strength: 1, bias: 1 }, guests: [A] });
  await repo.shareGuest(created.id, 'ゲストB', waiting);
  await repo.shareGuest(created.id, 'ゲストC', other);
  return repo.shareGuest(created.id, 'ゲストD', expired);
}

/** 受け渡し口の id ごとの応答を返す通信。呼ばれた要求を残す。 */
function fetcherOf(responses: Record<string, () => Response>): jest.Mock & Fetcher {
  return jest.fn(async (url: string) => {
    const id = url.slice(`${SHARE_ORIGIN}/api/requests/`.length);
    const respond = responses[id];
    if (!respond) throw new Error(`unexpected request: ${url}`);
    return respond();
  });
}

describe('guestState', () => {
  it('受け渡し口と期限で、入力待ち・期限切れ・普通のゲストを分ける', () => {
    expect(guestState(A, now)).toBe('plain');
    expect(guestState({ name: 'B', taste: null, share: waiting }, now)).toBe('waiting');
    expect(guestState({ name: 'B', taste: null, share: waiting }, waiting.expiresAt)).toBe('expired');
  });
});

describe('issueShare', () => {
  it('本文なしで発行し、名前を送らず、受け渡し口と URL を返す', async () => {
    const body = { id: waiting.id, url: `${SHARE_ORIGIN}/t#token`, key: waiting.key, expiresAt: waiting.expiresAt };
    const fetcher = jest.fn(async () => json(body, 201));
    expect(await issueShare(fetcher)).toEqual(body);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(`${SHARE_ORIGIN}/api/requests`, { method: 'POST', headers: { 'Content-Length': '0' } });
  });

  it.each([
    ['201 以外', () => json({ id: waiting.id, url: `${SHARE_ORIGIN}/t#token`, key: 'k', expiresAt: 1 }, 429)],
    ['id の形の誤り', () => json({ id: 'x', url: `${SHARE_ORIGIN}/t#token`, key: 'k', expiresAt: 1 }, 201)],
    ['鍵がない', () => json({ id: waiting.id, url: `${SHARE_ORIGIN}/t#token`, expiresAt: 1 }, 201)],
    ['期限が数でない', () => json({ id: waiting.id, url: `${SHARE_ORIGIN}/t#token`, key: 'k', expiresAt: '1' }, 201)],
    ['URL がほかの場所', () => json({ id: waiting.id, url: 'https://example.com/t#token', key: 'k', expiresAt: 1 }, 201)],
  ])('%s は例外', async (_, respond) => {
    await expect(issueShare(async () => respond())).rejects.toThrow();
  });
});

describe('fetchShareAnswer', () => {
  it('鍵を Authorization: Bearer で付けて受け取る', async () => {
    const fetcher = jest.fn(async () => json({ expiresAt: 10_000, answer: null }, 200));
    expect(await fetchShareAnswer(waiting, fetcher)).toBeNull();
    expect(fetcher).toHaveBeenCalledWith(`${SHARE_ORIGIN}/api/requests/${waiting.id}`, { headers: { Authorization: `Bearer ${waiting.key}` } });
  });

  it('メモは 500 文字（コードポイント）まで受け取る', async () => {
    const notes = '😀'.repeat(500);
    expect(await fetchShareAnswer(waiting, async () => json(answered({ strength: 0, bias: 0 }, notes), 200))).toEqual({ taste: { strength: 0, bias: 0 }, notes });
  });
});

describe('receiveShares', () => {
  it('届いた人に味わいとメモを入れて受け渡し口を消し、ほかのゲストと列は変えない。期限切れには通信しない', async () => {
    const before = await sharedBrew();
    const fetcher = fetcherOf({
      [waiting.id]: () => json(answered({ strength: -1, bias: 1 }, '香りがいい'), 200),
      [other.id]: () => json(answered({ strength: 0, bias: -1 }, ''), 200),
    });
    const saved = await receiveShares(before, now, fetcher, repo.receiveGuest);
    expect(saved.guests).toEqual([
      A,
      { name: 'ゲストB', taste: { strength: -1, bias: 1 }, notes: '香りがいい' },
      { name: 'ゲストC', taste: { strength: 0, bias: -1 } },
      { name: 'ゲストD', taste: null, share: expired },
    ]);
    expect({ ...saved, guests: undefined }).toEqual({ ...before, guests: undefined });
    expect(await repo.getBrew(before.id)).toEqual(saved);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('未着なら記録を変えない', async () => {
    const before = await sharedBrew();
    const fetcher = fetcherOf({
      [waiting.id]: () => json({ expiresAt: 10_000, answer: null }, 200),
      [other.id]: () => json({ expiresAt: 10_000, answer: null }, 200),
    });
    expect(await receiveShares(before, now, fetcher, repo.receiveGuest)).toEqual(before);
    expect(await repo.getBrew(before.id)).toEqual(before);
  });

  it('期限切れの人だけなら通信せず、記録を変えない', async () => {
    const before = await sharedBrew();
    const fetcher = fetcherOf({});
    expect(await receiveShares(before, 20_000, fetcher, repo.receiveGuest)).toEqual(before);
    expect(fetcher).not.toHaveBeenCalled();
    expect(await repo.getBrew(before.id)).toEqual(before);
  });

  it('入力待ちのゲストがいなければ通信しない', async () => {
    const created = await repo.createBrew({ beanId: null, startedAt: 1, durationSec: null, beanWeight: null, waterWeight: null, grind: null, waterTemp: null, pours: [], notes: '' });
    const before = await repo.updateBrew(created.id, { ...created, taste: null, guests: [A] });
    const fetcher = fetcherOf({});
    expect(await receiveShares(before, now, fetcher, repo.receiveGuest)).toEqual(before);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    ['通信の例外', () => Promise.reject(new Error(`offline: ${SHARE_ORIGIN}/api/requests/${waiting.id}`))],
    ['JSON でない本文', () => new Response(`{"key":"${waiting.key}"`, { status: 200 })],
    ['期限内の 404', () => new Response(null, { status: 404 })],
    ['500', () => new Response(null, { status: 500 })],
    ['味わいが範囲外', () => json(answered({ strength: 2, bias: 0 }, ''), 200)],
    ['メモが文字列でない', () => json(answered({ strength: 0, bias: 0 }, null), 200)],
    ['メモが 501 文字', () => json(answered({ strength: 0, bias: 0 }, '😀'.repeat(501)), 200)],
    ['answer がない', () => json({ expiresAt: 10_000 }, 200)],
  ])('%s では、その人は待ちのまま記録を変えず、例外を投げず、ほかの人の届いた内容は入る', async (_, respond) => {
    const before = await sharedBrew();
    const fetcher = fetcherOf({
      [waiting.id]: respond as () => Response,
      [other.id]: () => json(answered({ strength: 1, bias: 0 }, 'C のメモ'), 200),
    });
    const saved = await receiveShares(before, now, fetcher, repo.receiveGuest);
    expect(saved.guests).toEqual([
      A,
      { name: 'ゲストB', taste: null, share: waiting },
      { name: 'ゲストC', taste: { strength: 1, bias: 0 }, notes: 'C のメモ' },
      { name: 'ゲストD', taste: null, share: expired },
    ]);
    expect(await repo.getBrew(before.id)).toEqual(saved);
    expect(errors).toHaveBeenCalled();
    expectNoSecretsLogged();
  });

  it('保存の失敗も、その人を待ちのまま残し、ログに id・鍵・名前・メモを出さない', async () => {
    const before = await sharedBrew();
    await repo.shareGuest(before.id, 'ゲストB', { ...waiting, id: 'd'.repeat(64) });
    const fetcher = fetcherOf({
      [waiting.id]: () => json(answered({ strength: 1, bias: 0 }, 'B のメモ'), 200),
      [other.id]: () => json({ expiresAt: 10_000, answer: null }, 200),
    });
    const saved = await receiveShares(before, now, fetcher, repo.receiveGuest);
    expect(saved).toEqual(before);
    expect(errors).toHaveBeenCalled();
    expectNoSecretsLogged();
  });
});

/** ログに、受け渡し口の場所・id・鍵、ゲストの名前、メモが出ていない。 */
function expectNoSecretsLogged() {
  const logged = errors.mock.calls.flat().map((value: unknown) => (value instanceof Error ? `${value.message}\n${value.stack ?? ''}` : String(value))).join('\n');
  for (const secret of [SHARE_ORIGIN, waiting.id, waiting.key, other.id, other.key, 'ゲスト', 'メモ']) expect(logged).not.toContain(secret);
}
