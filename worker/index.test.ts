import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { themes } from '../src/theme/tokens';
import worker, { type Env } from './index';
import { fakeCtx, fakeEnv, fakeLimiter } from './testing';

jest.mock('cloudflare:workers', () => ({ DurableObject: class {} }), { virtual: true });

const root = join(__dirname, '..');

beforeEach(() => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
});

type Fake = {
  env: Env;
  store: Map<string, string>;
  ttls: number[];
};

// KV は Map にする。
function fake(): Fake {
  const store = new Map<string, string>();
  const ttls: number[] = [];
  const env = fakeEnv({
    REQUESTS: {
      get: async (key) => store.get(key) ?? null,
      put: async (key, value, { expirationTtl }) => {
        store.set(key, value);
        ttls.push(expirationTtl);
      },
    },
    ISSUE_LIMITER: fakeLimiter(10),
    ANSWER_LIMITER: fakeLimiter(20),
  });
  return { env, store, ttls };
}

function call(path: string, init?: RequestInit, env: Env = fake().env): Promise<Response> {
  return worker.fetch(new Request(`https://brewia.example${path}`, init), env, fakeCtx);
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
      run_worker_first: ['/api/*', '/i', '/t'],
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

  it('KV は binding だけで ID を持たない', () => {
    expect(config.kv_namespaces).toEqual([{ binding: 'REQUESTS' }]);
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
  it('/t は入力ページを Worker から直接返す', async () => {
    const response = await call('/t');
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(readFileSync(join(root, 'worker', 't.html'), 'utf8'));
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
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

function tokenOf(issued: Issued): string {
  return issued.url.split('#')[1];
}

function post(env: Env, path: string, body: unknown, ip = '192.0.2.1'): Promise<Response> {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  const headers = { 'CF-Connecting-IP': ip, 'Content-Length': String(new TextEncoder().encode(text).length) };
  return call(path, { method: 'POST', headers, body: text }, env);
}

function sendAnswer(env: Env, body: unknown, ip?: string): Promise<Response> {
  return post(env, '/api/answers', body, ip);
}

function checkToken(env: Env, body: unknown, ip?: string): Promise<Response> {
  return post(env, '/api/answers/check', body, ip);
}

function validAnswer(token: string, overrides: Record<string, unknown> = {}) {
  return { token, taste: { strength: 1, bias: -1 }, notes: '華やか', ...overrides };
}

describe('入力', () => {
  it('送った味わいとメモを、アプリが鍵で読める。応答に内容を載せない', async () => {
    const now = Date.parse('2026-12-22T00:00:00Z');
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    const { env } = fake();
    const issued: Issued = await (await issue(env)).json();
    clock.mockReturnValue(now + 1000);
    const response = await sendAnswer(env, validAnswer(tokenOf(issued)));
    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
    expectCommonHeaders(response);
    expect(await (await receive(env, issued.id, issued.key)).json()).toEqual({
      expiresAt: issued.expiresAt,
      answer: { taste: { strength: 1, bias: -1 }, notes: '華やか', answeredAt: now + 1000 },
    });
  });

  it('送り直しは上書きし、期限は発行からの残りのまま延びない', async () => {
    const now = Date.parse('2026-12-22T00:00:00Z');
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    const { env, ttls } = fake();
    const issued: Issued = await (await issue(env)).json();
    const token = tokenOf(issued);
    clock.mockReturnValue(now + 1000);
    expect((await sendAnswer(env, validAnswer(token))).status).toBe(204);
    clock.mockReturnValue(now + 2 * 24 * 60 * 60 * 1000 + 500);
    const second = validAnswer(token, { taste: { strength: 0, bias: 0 }, notes: '' });
    expect((await sendAnswer(env, second)).status).toBe(204);
    expect(ttls).toEqual([604800, 604799, 5 * 24 * 60 * 60]);
    const { answer, expiresAt } = await (await receive(env, issued.id, issued.key)).json();
    expect(expiresAt).toBe(issued.expiresAt);
    expect(answer).toEqual({
      taste: { strength: 0, bias: 0 },
      notes: '',
      answeredAt: now + 2 * 24 * 60 * 60 * 1000 + 500,
    });
  });

  it('期限を過ぎた・残り 60 秒未満・存在しない・形の誤ったトークンは 404 で、書かない', async () => {
    const now = Date.parse('2026-12-22T00:00:00Z');
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    const { env, store, ttls } = fake();
    const issued: Issued = await (await issue(env)).json();
    const token = tokenOf(issued);
    const before = store.get(issued.id);
    clock.mockReturnValue(now + SEVEN_DAYS_MS - 59 * 1000);
    expect((await sendAnswer(env, validAnswer(token))).status).toBe(404);
    expect((await checkToken(env, { token })).status).toBe(404);
    clock.mockReturnValue(now + SEVEN_DAYS_MS);
    expect((await sendAnswer(env, validAnswer(token))).status).toBe(404);
    expect((await checkToken(env, { token })).status).toBe(404);
    clock.mockReturnValue(now);
    expect((await sendAnswer(env, validAnswer('A'.repeat(43)))).status).toBe(404);
    expect((await sendAnswer(env, validAnswer(issued.id))).status).toBe(404);
    expect(store.get(issued.id)).toBe(before);
    expect(ttls).toEqual([604800]);
  });

  it('残りがちょうど 60 秒なら書ける', async () => {
    const now = Date.parse('2026-12-22T00:00:00Z');
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    const { env, ttls } = fake();
    const issued: Issued = await (await issue(env)).json();
    clock.mockReturnValue(now + SEVEN_DAYS_MS - 60 * 1000);
    expect((await sendAnswer(env, validAnswer(tokenOf(issued)))).status).toBe(204);
    expect(ttls).toEqual([604800, 60]);
  });

  it('期限を過ぎると、入力済みでも鍵で読めない', async () => {
    const now = Date.parse('2026-12-22T00:00:00Z');
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    const { env } = fake();
    const issued: Issued = await (await issue(env)).json();
    expect((await sendAnswer(env, validAnswer(tokenOf(issued)))).status).toBe(204);
    clock.mockReturnValue(now + SEVEN_DAYS_MS);
    expect((await receive(env, issued.id, issued.key)).status).toBe(404);
  });

  it('不正な味わいとキーは 400 で、書かない', async () => {
    const { env, ttls } = fake();
    const issued: Issued = await (await issue(env)).json();
    const token = tokenOf(issued);
    const invalid: unknown[] = [
      validAnswer(token, { taste: { strength: 2, bias: 0 } }),
      validAnswer(token, { taste: { strength: 0, bias: -2 } }),
      validAnswer(token, { taste: { strength: 0.5, bias: 0 } }),
      validAnswer(token, { taste: { strength: '1', bias: 0 } }),
      validAnswer(token, { taste: { strength: 1 } }),
      validAnswer(token, { taste: { strength: 1, bias: 0, extra: 0 } }),
      validAnswer(token, { taste: null }),
      validAnswer(token, { taste: [1, 0] }),
      validAnswer(token, { notes: 1 }),
      validAnswer(token, { token: 1 }),
      validAnswer(token, { bean: 'エチオピア' }),
      { token, notes: '' },
      { token, taste: { strength: 0, bias: 0 } },
      [validAnswer(token)],
      null,
    ];
    for (const body of invalid) {
      const response = await sendAnswer(env, body);
      expect(response.status).toBe(400);
      expectCommonHeaders(response);
    }
    expect(ttls).toEqual([604800]);
  });

  it('メモは 500 文字までとおり、501 文字は 400。絵文字も 1 文字と数える', async () => {
    const { env } = fake();
    const issued: Issued = await (await issue(env)).json();
    const token = tokenOf(issued);
    expect((await sendAnswer(env, validAnswer(token, { notes: 'あ'.repeat(500) }))).status).toBe(204);
    expect((await sendAnswer(env, validAnswer(token, { notes: '😀'.repeat(500) }))).status).toBe(204);
    expect((await sendAnswer(env, validAnswer(token, { notes: 'あ'.repeat(501) }))).status).toBe(400);
    expect((await sendAnswer(env, validAnswer(token, { notes: '😀'.repeat(501) }))).status).toBe(400);
  });

  it('本文が JSON でない・4096 バイトを超えると 400', async () => {
    const { env } = fake();
    const issued: Issued = await (await issue(env)).json();
    const token = tokenOf(issued);
    expect((await sendAnswer(env, 'token=x')).status).toBe(400);
    expect((await sendAnswer(env, '')).status).toBe(400);
    const padded = JSON.stringify(validAnswer(token)).replace('{', `{${' '.repeat(4096)}`);
    expect((await sendAnswer(env, padded)).status).toBe(400);
  });

  it('Content-Length が無い・上限を超える本文は読まずに 400', async () => {
    const { env } = fake();
    const issued: Issued = await (await issue(env)).json();
    const text = JSON.stringify(validAnswer(tokenOf(issued)));
    for (const length of [undefined, '4097', 'abc']) {
      const headers: Record<string, string> = { 'CF-Connecting-IP': '192.0.2.1' };
      if (length !== undefined) headers['Content-Length'] = length;
      const request = new Request('https://brewia.example/api/answers', { method: 'POST', headers, body: text });
      const read = jest.spyOn(request.body!, 'getReader');
      expect((await worker.fetch(request, env, fakeCtx)).status).toBe(400);
      expect(read).not.toHaveBeenCalled();
    }
  });

  it('Content-Length より長い本文は、上限を超えた時点で読むのをやめて 400', async () => {
    const { env, ttls } = fake();
    await issue(env);
    const chunk = new TextEncoder().encode(' '.repeat(1024));
    let pulls = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(chunk);
      },
    });
    const request = new Request('https://brewia.example/api/answers', {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '192.0.2.1', 'Content-Length': '10' },
      body,
      duplex: 'half',
    } as RequestInit);
    expect((await worker.fetch(request, env, fakeCtx)).status).toBe(400);
    // 1024 バイトずつ 5 回目で 4096 バイトを超え、そこで読むのをやめる。
    expect(pulls).toBeGreaterThanOrEqual(5);
    expect(pulls).toBeLessThanOrEqual(6);
    expect(ttls).toEqual([604800]);
  });

  it('同じ IP からの 21 回目は、本文が不正でも 429', async () => {
    const { env } = fake();
    const issued: Issued = await (await issue(env)).json();
    const token = tokenOf(issued);
    for (let i = 0; i < 10; i++) {
      expect((await checkToken(env, { token })).status).toBe(204);
      expect((await sendAnswer(env, validAnswer(token))).status).toBe(204);
    }
    const response = await sendAnswer(env, 'not json');
    expect(response.status).toBe(429);
    expectCommonHeaders(response);
    expect((await checkToken(env, { token })).status).toBe(429);
    expect((await sendAnswer(env, validAnswer(token), '192.0.2.2')).status).toBe(204);
  });

  it('CF-Connecting-IP が無いと 400', async () => {
    const { env } = fake();
    const issued: Issued = await (await issue(env)).json();
    const body = JSON.stringify(validAnswer(tokenOf(issued)));
    expect((await call('/api/answers', { method: 'POST', body }, env)).status).toBe(400);
    expect((await call('/api/answers/check', { method: 'POST', body: JSON.stringify({ token: tokenOf(issued) }) }, env)).status).toBe(400);
  });

  it('入力用のトークンでは、送った内容を読めない', async () => {
    const { env } = fake();
    const issued: Issued = await (await issue(env)).json();
    const token = tokenOf(issued);
    expect((await sendAnswer(env, validAnswer(token))).status).toBe(204);
    expect((await receive(env, issued.id, token)).status).toBe(404);
    expect((await call(`/api/answers/${token}`, {}, env)).status).toBe(404);
    expect((await call('/api/answers', { headers: { 'CF-Connecting-IP': '192.0.2.1' } }, env)).status).toBe(404);
  });
});

describe('開いたときの確認', () => {
  it('使えるトークンは 204、存在しないトークンは 404。どちらも本文は空', async () => {
    const { env } = fake();
    const issued: Issued = await (await issue(env)).json();
    expect((await sendAnswer(env, validAnswer(tokenOf(issued)))).status).toBe(204);
    const ok = await checkToken(env, { token: tokenOf(issued) });
    expect(ok.status).toBe(204);
    expect(await ok.text()).toBe('');
    expectCommonHeaders(ok);
    const missing = await checkToken(env, { token: 'A'.repeat(43) });
    expect(missing.status).toBe(404);
    expect(await missing.text()).toBe('');
  });

  it('本文がトークンの文字列だけでないと 400', async () => {
    const { env } = fake();
    const issued: Issued = await (await issue(env)).json();
    const token = tokenOf(issued);
    for (const body of [{}, { token: 1 }, { token, notes: '' }, 'x', [token]]) {
      expect((await checkToken(env, body)).status).toBe(400);
    }
  });
});

describe('site/robots.txt', () => {
  it('前の版の入力ページと API を検索に載せない', () => {
    const robots = readFileSync(join(root, 'site', 'robots.txt'), 'utf8');
    expect(robots).toMatch(/^User-agent: \*$/m);
    // 招待のページは、共有したときに題名と画像が出るように読ませ、noindex のヘッダーで検索から外す。
    expect(robots).not.toMatch(/^Disallow: \/i/m);
    expect(robots).toMatch(/^Disallow: \/t$/m);
    expect(robots).toMatch(/^Disallow: \/api$/m);
  });
});

describe('worker/t.html', () => {
  const page = readFileSync(join(root, 'worker', 't.html'), 'utf8');

  it('外部の資源を読まない', () => {
    expect(page).not.toMatch(/(src|href)=["']?(https?:)?\/\//i);
    expect(page).not.toMatch(/<link\b/i);
    expect(page).not.toMatch(/<script\b[^>]*\bsrc=/i);
    expect(page).not.toMatch(/@import|url\(/i);
  });

  it('入力は図の 9 つのボタンとメモの欄と送るボタンだけ', () => {
    const cells = [...page.matchAll(/<button type="button"[^>]*data-strength="(-?\d)" data-bias="(-?\d)" aria-label="([^"]+)" aria-pressed="false">/g)];
    expect(cells.map(([, strength, bias]) => `${strength},${bias}`)).toEqual(
      [1, 0, -1].flatMap((strength) => [-1, 0, 1].map((bias) => `${strength},${bias}`)),
    );
    expect(cells.map(([, , , label]) => label)).toEqual(['濃い・酸味', '濃い', '濃い・苦味', '酸味', 'ちょうどいい', '苦味', '薄い・酸味', '薄い', '薄い・苦味']);
    expect(page.match(/<button\b/g)).toHaveLength(10);
    expect(page.match(/<textarea\b/g)).toHaveLength(1);
    expect(page).not.toMatch(/<(input|select|form)\b/i);
    for (const word of ['豆', '湯温', '抽出', '名前']) expect(page).not.toContain(word);
    for (const word of ['濃い', '薄い', '酸味', '苦味', 'メモ', '送る', '/500']) expect(page).toContain(word);
  });

  it('トークンをフラグメントから読み、本文で送る', () => {
    expect(page).toContain('location.hash');
    expect(page).not.toMatch(/location\.(search|pathname)|[?&]token=/);
    expect(page).toContain("post('/api/answers/check', { token })");
    expect(page).toContain("post('/api/answers', { token, taste, notes: notes.value })");
  });

  it('使えないトークンでは図とメモの代わりに使えないことを示す', () => {
    expect(page).toContain('この URL は使えません');
    expect(page).toMatch(/if \(token === ''\) return showGone\(\);/);
    expect(page.match(/response\.status === 404\) return showGone\(\);/g)).toHaveLength(2);
  });

  it('明暗の色がアプリの色と一致する', () => {
    const names = {
      bg: 'background', surface: 'surface', text: 'text', muted: 'textMuted', border: 'tickMajor', divider: 'faint',
      accent: 'accent', primary: 'primary', 'on-primary': 'onPrimary', danger: 'danger', 'disabled-bg': 'disabledSurface', 'disabled-text': 'disabledText',
    } as const;
    const [light, dark] = [/^:root\{color-scheme:light dark;([^}]+)\}$/m, /^@media\(prefers-color-scheme:dark\)\{:root\{([^}]+)\}\}$/m].map((pattern) => {
      const block = page.match(pattern)?.[1] ?? '';
      return Object.fromEntries([...block.matchAll(/--([a-z-]+):(#[0-9A-F]{6})/g)].map(([, name, color]) => [name, color]));
    });
    for (const [scheme, colors] of [['light', light], ['dark', dark]] as const) {
      expect(Object.keys(colors).sort()).toEqual(Object.keys(names).sort());
      for (const [name, key] of Object.entries(names)) expect(colors[name]).toBe(themes[scheme].colors[key]);
    }
  });
});
