import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import worker, { type Env } from './index';
import { fakeCtx, fakeEnv } from './testing';

jest.mock('cloudflare:workers', () => ({ DurableObject: class {} }), { virtual: true });

const root = join(__dirname, '..');

function call(path: string, init?: RequestInit, env: Env = fakeEnv({})): Promise<Response> {
  return worker.fetch(new Request(`https://brewia.example${path}`, init), env, fakeCtx);
}

function expectCommonHeaders(response: Response) {
  expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
  expect(response.headers.get('Cache-Control')).toBe('no-store');
}

describe('wrangler.jsonc', () => {
  const config = JSON.parse(readFileSync(join(root, 'wrangler.jsonc'), 'utf8'));

  it('Worker を先に通す道筋と、公開ページの配布を持つ', () => {
    expect(config.main).toBe('worker/index.ts');
    expect(config.assets).toEqual({
      directory: './site',
      run_worker_first: ['/api/*', '/i'],
    });
  });

  it('独自ドメインと、配信済みのアプリが使う workers.dev の、両方で動く', () => {
    expect(config.routes).toEqual([{ pattern: 'brewia.catenaria.dev', custom_domain: true }]);
    expect(config.workers_dev).toBe(true);
  });

  it('招待とアカウントは、無料プランで使える SQLite の Durable Object に置く', () => {
    expect(config.durable_objects).toEqual({ bindings: [{ name: 'INVITES', class_name: 'Invite' }, { name: 'ACCOUNTS', class_name: 'Account' }] });
    expect(config.migrations).toEqual([{ tag: 'v1', new_sqlite_classes: ['Invite'] }, { tag: 'v2', new_sqlite_classes: ['Account'] }]);
  });

  it('発行、入力、ログイン、同期の回数を IP ごとに絞る', () => {
    expect(config.ratelimits).toEqual([
      { name: 'ISSUE_LIMITER', namespace_id: '1471', simple: { limit: 10, period: 60 } },
      { name: 'ANSWER_LIMITER', namespace_id: '1472', simple: { limit: 20, period: 60 } },
      { name: 'SESSION_LIMITER', namespace_id: '1473', simple: { limit: 10, period: 60 } },
      { name: 'SYNC_LIMITER', namespace_id: '1474', simple: { limit: 60, period: 60 } },
    ]);
  });

  it('リクエストごとの自動の記録は切り、自分で書く失敗の 1 行だけを残す', () => {
    expect(config.observability).toEqual({ enabled: true, logs: { invocation_logs: false } });
  });
});

describe('Worker の道筋', () => {
  it.each([
    ['GET', '/x'],
    ['GET', '/t'],
    ['POST', '/api/x'],
    ['POST', '/api/requests'],
    ['GET', `/api/requests/${'0'.repeat(64)}`],
    ['POST', '/api/answers'],
    ['POST', '/api/answers/check'],
  ])('知らない道筋 %s %s は、何にも触れず、本文のない 404', async (method, path) => {
    const body = method === 'POST' ? JSON.stringify({ token: 'A'.repeat(43), taste: { strength: 0, bias: 0 }, notes: '' }) : undefined;
    const headers = { 'CF-Connecting-IP': '192.0.2.1', 'Content-Length': String(body?.length ?? 0), Authorization: `Bearer ${'A'.repeat(43)}` };
    const response = await call(path, { method, headers, body });
    expect(response.status).toBe(404);
    expect(await response.text()).toBe('');
    expectCommonHeaders(response);
  });
});

describe('site/robots.txt', () => {
  it('API を検索に載せない', () => {
    const robots = readFileSync(join(root, 'site', 'robots.txt'), 'utf8');
    expect(robots).toMatch(/^User-agent: \*$/m);
    // 招待のページは、共有したときに題名と画像が出るように読ませ、noindex のヘッダーで検索から外す。
    expect(robots).not.toMatch(/^Disallow: \/i/m);
    expect(robots).toMatch(/^Disallow: \/api$/m);
  });
});
