import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import worker, { type Env } from './index';

const root = join(__dirname, '..');

function fakeEnv(): Env {
  return {
    REQUESTS: {
      get: async () => null,
      put: async () => {},
    },
    ISSUE_LIMITER: { limit: async () => ({ success: true }) },
    ANSWER_LIMITER: { limit: async () => ({ success: true }) },
    ASSETS: {
      fetch: async () => new Response('<p>入力ページ</p>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    },
  };
}

function call(path: string, init?: RequestInit): Promise<Response> {
  return worker.fetch(new Request(`https://brewia.example${path}`, init), fakeEnv());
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
      binding: 'ASSETS',
      run_worker_first: ['/api/*', '/t'],
    });
  });

  it('KV は binding だけで ID を持たない', () => {
    expect(config.kv_namespaces).toEqual([{ binding: 'REQUESTS' }]);
  });

  it('発行と入力の回数を IP ごとに絞る', () => {
    expect(config.ratelimits).toEqual([
      { name: 'ISSUE_LIMITER', namespace_id: '1471', simple: { limit: 10, period: 60 } },
      { name: 'ANSWER_LIMITER', namespace_id: '1472', simple: { limit: 20, period: 60 } },
    ]);
  });

  it('ログを残さない', () => {
    expect(config.observability.enabled).toBe(false);
  });
});

describe('Worker の道筋', () => {
  it('/t は入力ページに見出しを足して返す', async () => {
    const response = await call('/t');
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('<p>入力ページ</p>');
    expect(response.headers.get('Content-Type')).toBe('text/html');
    expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
    expectCommonHeaders(response);
  });

  it('知らない /api/ の道筋は 404', async () => {
    const response = await call('/api/x', { method: 'POST' });
    expect(response.status).toBe(404);
    expectCommonHeaders(response);
  });
});

describe('site/robots.txt', () => {
  it('入力ページと API を検索に載せない', () => {
    const robots = readFileSync(join(root, 'site', 'robots.txt'), 'utf8');
    expect(robots).toMatch(/^User-agent: \*$/m);
    expect(robots).toMatch(/^Disallow: \/t$/m);
    expect(robots).toMatch(/^Disallow: \/api$/m);
  });
});
