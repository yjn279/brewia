import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import worker, { type Env } from './index';

const root = join(__dirname, '..');

afterEach(() => {
  jest.restoreAllMocks();
});

type Fake = {
  env: Env;
  store: Map<string, string>;
  ttls: number[];
};

// KV は Map に、上限は回数を数えて limit 回まで通す偽物にする。
function fakeLimiter(limit: number) {
  const counts = new Map<string, number>();
  return {
    limit: async ({ key }: { key: string }) => {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { success: count <= limit };
    },
  };
}

function fake(): Fake {
  const store = new Map<string, string>();
  const ttls: number[] = [];
  const env: Env = {
    REQUESTS: {
      get: async (key) => store.get(key) ?? null,
      put: async (key, value, { expirationTtl }) => {
        store.set(key, value);
        ttls.push(expirationTtl);
      },
    },
    ISSUE_LIMITER: fakeLimiter(10),
    ANSWER_LIMITER: fakeLimiter(20),
    ASSETS: {
      fetch: async () => new Response('<p>入力ページ</p>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    },
  };
  return { env, store, ttls };
}

function call(path: string, init?: RequestInit, env: Env = fake().env): Promise<Response> {
  return worker.fetch(new Request(`https://brewia.example${path}`, init), env);
}

type Issued = { id: string; url: string; key: string; expiresAt: number };

async function issue(env: Env, ip = '192.0.2.1'): Promise<Response> {
  return call('/api/requests', { method: 'POST', headers: { 'CF-Connecting-IP': ip } }, env);
}

function receive(env: Env, id: string, key?: string): Promise<Response> {
  const headers: Record<string, string> = key === undefined ? {} : { Authorization: `Bearer ${key}` };
  return call(`/api/requests/${id}`, { headers }, env);
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const BASE64URL_256_BITS = /^[A-Za-z0-9_-]{43}$/;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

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

describe('発行', () => {
  it('入力用の URL のフラグメントにトークンを置き、受け取り用の鍵と期限を返す', async () => {
    const now = Date.parse('2026-12-22T00:00:00Z');
    jest.spyOn(Date, 'now').mockReturnValue(now);
    const { env } = fake();
    const response = await issue(env);
    expect(response.status).toBe(201);
    expectCommonHeaders(response);
    const body: Issued = await response.json();
    expect(Object.keys(body).sort()).toEqual(['expiresAt', 'id', 'key', 'url']);
    const [base, token] = body.url.split('#');
    expect(base).toBe('https://brewia.example/t');
    expect(token).toMatch(BASE64URL_256_BITS);
    expect(body.key).toMatch(BASE64URL_256_BITS);
    expect(body.key).not.toBe(token);
    expect(body.id).toBe(await sha256Hex(token));
    expect(body.expiresAt).toBe(now + SEVEN_DAYS_MS);
  });

  it('発行のたびに別のトークンと鍵を作る', async () => {
    const { env } = fake();
    const first: Issued = await (await issue(env)).json();
    const second: Issued = await (await issue(env)).json();
    expect(second.url).not.toBe(first.url);
    expect(second.key).not.toBe(first.key);
    expect(second.id).not.toBe(first.id);
  });

  it('KV のキーはトークンのハッシュで、トークンと鍵そのものを保存せず、7 日で消える', async () => {
    const { env, store, ttls } = fake();
    const body: Issued = await (await issue(env)).json();
    const token = body.url.split('#')[1];
    expect([...store.keys()]).toEqual([body.id]);
    const value = store.get(body.id)!;
    expect(value).not.toContain(token);
    expect(value).not.toContain(body.key);
    expect(JSON.parse(value)).toEqual({
      keyHash: await sha256Hex(body.key),
      expiresAt: body.expiresAt,
      answer: null,
    });
    expect(ttls).toEqual([604800]);
  });

  it('同じ IP からの 11 回目は 429', async () => {
    const { env } = fake();
    for (let i = 0; i < 10; i++) {
      expect((await issue(env)).status).toBe(201);
    }
    const response = await issue(env);
    expect(response.status).toBe(429);
    expectCommonHeaders(response);
    expect((await issue(env, '192.0.2.2')).status).toBe(201);
  });

  it('CF-Connecting-IP が無いと 400', async () => {
    const response = await call('/api/requests', { method: 'POST' });
    expect(response.status).toBe(400);
  });
});

describe('受け取り', () => {
  it('正しい鍵で、未入力の answer: null を読める', async () => {
    const { env } = fake();
    const body: Issued = await (await issue(env)).json();
    const response = await receive(env, body.id, body.key);
    expect(response.status).toBe(200);
    expectCommonHeaders(response);
    expect(await response.json()).toEqual({ expiresAt: body.expiresAt, answer: null });
  });

  it('鍵なし・誤った鍵・別の発行の鍵・入力用トークンでは 404', async () => {
    const { env } = fake();
    const body: Issued = await (await issue(env)).json();
    const other: Issued = await (await issue(env)).json();
    const token = body.url.split('#')[1];
    for (const key of [undefined, '', 'x'.repeat(43), other.key, token]) {
      const response = await receive(env, body.id, key);
      expect(response.status).toBe(404);
      expectCommonHeaders(response);
    }
  });

  it('存在しない id と形の誤った id は 404', async () => {
    const { env } = fake();
    const body: Issued = await (await issue(env)).json();
    expect((await receive(env, '0'.repeat(64), body.key)).status).toBe(404);
    expect((await receive(env, body.url.split('#')[1], body.key)).status).toBe(404);
  });

  it('7 日を過ぎると、KV に値が残っていても正しい鍵で 404', async () => {
    const now = Date.parse('2026-12-22T00:00:00Z');
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    const { env } = fake();
    const body: Issued = await (await issue(env)).json();
    clock.mockReturnValue(now + SEVEN_DAYS_MS - 1);
    expect((await receive(env, body.id, body.key)).status).toBe(200);
    clock.mockReturnValue(now + SEVEN_DAYS_MS);
    expect((await receive(env, body.id, body.key)).status).toBe(404);
  });

  it('受け取りの道筋に GET 以外の方法は 404', async () => {
    const { env } = fake();
    const body: Issued = await (await issue(env)).json();
    const response = await call(`/api/requests/${body.id}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${body.key}` },
    }, env);
    expect(response.status).toBe(404);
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
