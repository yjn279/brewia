import type { SyncRequest } from '@/db';
import { SITE_URL } from '@/server';
import { addLink, endSession, exchange, Refused, removeAccount, removeLink, startSession, type GoogleGrant } from './server';

const key = `${'a'.repeat(64)}.${'B'.repeat(43)}`;
const grant: GoogleGrant = { provider: 'google', code: 'one-time-code', codeVerifier: 'the-verifier', redirectUri: 'com.yjn279.brewia:/oauthredirect' };
const request: SyncRequest = { format: 1, cursor: 3, changes: [{ uid: 'b'.repeat(32), kind: 'beans', editedAt: 1, data: { name: 'ひみつの豆' } }] };
const other = `${'c'.repeat(64)}.${'D'.repeat(43)}`;
const news = { accepted: false, cursor: 5, news: [], links: ['google', 'apple'] };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const signal = expect.any(AbortSignal) as AbortSignal;

const calls = {
  ログイン: (respond: () => Response | Promise<Response>) => startSession(grant, async () => respond()),
  ログアウト: (respond: () => Response | Promise<Response>) => endSession(key, async () => respond()),
  同期: (respond: () => Response | Promise<Response>) => exchange(key, request, async () => respond()),
  紐付け: (respond: () => Response | Promise<Response>) => addLink(key, other, 5, async () => respond()),
  外すこと: (respond: () => Response | Promise<Response>) => removeLink(key, 'apple', async () => respond()),
  アカウントの削除: (respond: () => Response | Promise<Response>) => removeAccount(key, async () => respond()),
};

describe('受け口との通信', () => {
  it.each([grant, { provider: 'apple', code: 'one-time-code' } as const])('$provider の引換コードを渡し、鍵を受け取る', async (given) => {
    const fetcher = jest.fn(async () => json({ key }));
    expect(await startSession(given, fetcher)).toBe(key);
    expect(fetcher).toHaveBeenCalledWith(`${SITE_URL}api/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(given), signal });
  });

  it('鍵を付けて、送る記録を渡し、返事を受け取る', async () => {
    const fetcher = jest.fn(async () => json(news));
    expect(await exchange(key, request, fetcher)).toEqual(news);
    expect(fetcher).toHaveBeenCalledWith(`${SITE_URL}api/sync`, {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal,
    });
  });

  it.each([['ログアウト', endSession, 'api/session'], ['アカウントの削除', removeAccount, 'api/account']] as const)('%sは、鍵を付けて消しに行く', async (_, call, path) => {
    const fetcher = jest.fn(async () => new Response(null, { status: 204 }));
    await call(key, fetcher);
    expect(fetcher).toHaveBeenCalledWith(`${SITE_URL}${path}`, { method: 'DELETE', headers: { Authorization: `Bearer ${key}` }, signal });
  });

  it('紐付けは、いまの鍵を付けて、もう 1 つの鍵と、受け取り終えた続き番号を渡す', async () => {
    const fetcher = jest.fn(async () => new Response(null, { status: 204 }));
    await addLink(key, other, 5, fetcher);
    expect(fetcher).toHaveBeenCalledWith(`${SITE_URL}api/links`, {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ key: other, cursor: 5 }), signal,
    });
  });

  it.each([[204, true], [409, false]])('外すことが %s なら、外れているかは %s', async (status, removed) => {
    const fetcher = jest.fn(async () => new Response(null, { status }));
    expect(await removeLink(key, 'apple', fetcher)).toBe(removed);
    expect(fetcher).toHaveBeenCalledWith(`${SITE_URL}api/links/apple`, { method: 'DELETE', headers: { Authorization: `Bearer ${key}` }, signal });
  });

  it.each([['ない', undefined], ['空', []]])('同期の返事に、紐付いている相手が%sなら例外', async (_, links) => {
    await expect(calls.同期(() => json({ ...news, links }))).rejects.toThrow('unexpected body');
  });

  it('ログアウトは、鍵がもう無効でも終える', async () => {
    await expect(endSession(key, async () => new Response(null, { status: 401 }))).resolves.toBeUndefined();
  });

  it.each([[401, 'signedOut'], [409, 'outdated'], [413, 'full']])('同期が %s なら、断られたわけ（%s）が分かる', async (status, reason) => {
    const failure = await calls.同期(() => new Response(null, { status })).catch((cause: unknown) => cause);
    expect(failure).toBeInstanceOf(Refused);
    expect((failure as Refused).reason).toBe(reason);
  });

  it.each(['紐付け', '外すこと', 'アカウントの削除'] as const)('%sが 401 なら、もうアカウントが消えていると分かる', async (name) => {
    await expect(calls[name](() => new Response(null, { status: 401 }))).rejects.toMatchObject({ reason: 'signedOut' });
  });

  it.each(['ログイン', 'ログアウト', '同期', '紐付け', '外すこと', 'アカウントの削除'] as const)('%sの失敗は例外で、例外の文に URL・鍵・コード・記録を出さない', async (name) => {
    const failures = [
      () => Promise.reject(new Error(`offline ${SITE_URL} ${key}`)), () => new Response(null, { status: 429 }), () => new Response(null, { status: 502 }),
      ...(name === 'ログイン' || name === '同期' ? [() => new Response('x'), () => json({ key: 'short', news: 'ひみつの豆' })] : []),
    ];
    for (const respond of failures) {
      const failure = await calls[name](respond).catch((cause: unknown) => cause);
      expect(failure).toBeInstanceOf(Error);
      for (const secret of [SITE_URL, key, other, grant.code, grant.codeVerifier, 'ひみつの豆']) expect(String((failure as Error).stack)).not.toContain(secret);
    }
  });
});
