import { DatabaseSync } from 'node:sqlite';
import { expo } from '../app.json';
import worker, { type Env, Account } from './index';
import { fakeCtx, fakeEnv, fakeLimiter } from './testing';

// Durable Object の土台は、受け取った ctx と env を持つだけ。
jest.mock('cloudflare:workers', () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}), { virtual: true });

const GOOGLE_CLIENT_ID = 'test.apps.googleusercontent.com';
const APPLE_KEY_ID = 'TESTKEY001';
const KEY = /^[0-9a-f]{64}\.[A-Za-z0-9_-]{43}$/;

// 秘密の鍵は、テストのたびに作る。
let applePair: CryptoKeyPair;
let applePem: string;
beforeAll(async () => {
  applePair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const der = Buffer.from(await crypto.subtle.exportKey('pkcs8', applePair.privateKey)).toString('base64');
  applePem = `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g)!.join('\n')}\n-----END PRIVATE KEY-----\n`;
});

// Google と Apple への通信は、偽の応答に差し替える。ログに書いてよいのは、失敗の記録（log.ts）の warn と error だけ。
const REPORT_KEYS = ['route', 'kind', 'status', 'error'];
let outside: jest.SpyInstance<Promise<Response>, [string, RequestInit]>;
let logs: jest.SpyInstance[];
let reports: jest.SpyInstance[];
beforeEach(() => {
  jest.replaceProperty(expo.extra, 'googleClientId', GOOGLE_CLIENT_ID);
  outside = jest.spyOn(globalThis, 'fetch') as unknown as typeof outside;
  outside.mockRejectedValue(new Error('用意していない通信'));
  logs = (['log', 'info', 'debug'] as const).map((level) => jest.spyOn(console, level));
  reports = (['warn', 'error'] as const).flatMap((level) => jest.spyOn(console, level).mockImplementation(() => {}));
});
afterEach(() => {
  for (const log of logs) expect(log).not.toHaveBeenCalled();
  for (const [line, ...rest] of reports.flatMap((report) => report.mock.calls)) {
    expect(rest).toEqual([]);
    expect(Object.keys(line).every((key) => REPORT_KEYS.includes(key))).toBe(true);
  }
  jest.restoreAllMocks();
});

// size は、置き場の大きさ（バイト）として答える数。blocked は、ほかの呼び出しを待たせている処理。
type Slot = { values: Map<string, unknown>; db: DatabaseSync; size: number; blocked: Promise<unknown> | null; account: Account };

// 名前ごとに 1 つの Account を作る。置いた値は、本物と同じく写しで受け渡す。reach は、置き場を呼ぶたびに、その前に呼ぶ。
function fakeAccounts() {
  const hooks = { reach: async () => {} };
  const slots = new Map<string, Slot>();
  const slotOf = (name: string): Slot => {
    const existing = slots.get(name);
    if (existing) return existing;
    const slot = { values: new Map(), db: new DatabaseSync(':memory:'), size: 0, blocked: null } as unknown as Slot;
    const storage = {
      kv: {
        get: (key: string) => structuredClone(slot.values.get(key)),
        put: (key: string, value: unknown) => void slot.values.set(key, structuredClone(value)),
      },
      sql: {
        get databaseSize() {
          return slot.size;
        },
        exec: (query: string, ...bindings: (string | number)[]) => {
          const rows = slot.db.prepare(query).all(...bindings);
          return { toArray: () => rows };
        },
      },
      transactionSync: (callback: () => void) => {
        slot.db.exec('BEGIN');
        try {
          callback();
          slot.db.exec('COMMIT');
        } catch (error) {
          slot.db.exec('ROLLBACK');
          throw error;
        }
      },
      deleteAll: async () => {
        slot.values.clear();
        slot.db = new DatabaseSync(':memory:');
      },
    };
    const blockConcurrencyWhile = (work: () => Promise<unknown>) => (slot.blocked = work().finally(() => { slot.blocked = null; }));
    slot.account = new Account({ id: { name }, storage, blockConcurrencyWhile } as unknown as ConstructorParameters<typeof Account>[0], { ACCOUNTS } as Env);
    slots.set(name, slot);
    return slot;
  };
  const ACCOUNTS = {
    getByName: (name: string) => new Proxy({}, {
      get: (_, method: string) => async (...args: unknown[]) => {
        await hooks.reach();
        const slot = slotOf(name);
        while (slot.blocked) await slot.blocked.catch(() => {});
        return (slot.account as unknown as Record<string, (...rest: unknown[]) => unknown>)[method](...args);
      },
    }),
  } as Env['ACCOUNTS'];
  return { ACCOUNTS, slots, hooks };
}

function fake(overrides: Partial<Env> = {}) {
  const { ACCOUNTS, slots, hooks } = fakeAccounts();
  const env = fakeEnv({
    ACCOUNTS,
    SESSION_LIMITER: fakeLimiter(10),
    SYNC_LIMITER: fakeLimiter(60),
    APPLE_PRIVATE_KEY: applePem,
    APPLE_KEY_ID,
    ...overrides,
  });
  return { env, slots, hooks };
}

const tables = ({ db }: Slot) => db.prepare('SELECT name FROM sqlite_master').all();
const isEmpty = (slot: Slot) => slot.values.size === 0 && tables(slot).length === 0;
/** 何かを置いている置き場の名前。 */
const usedSlots = (slots: Map<string, Slot>) => [...slots].filter(([, slot]) => !isEmpty(slot)).map(([name]) => name);

let lastIp = 0;
// 回数の上限を確かめるテストのほかは、毎回ちがう IP から呼ぶ。
function anyIp(): string {
  lastIp += 1;
  return `2001:db8::${lastIp.toString(16)}`;
}

type Options = { key?: string; body?: unknown; ip?: string };

function call(env: Env, method: string, path: string, { key, body, ip = anyIp() }: Options = {}): Promise<Response> {
  const headers = new Headers({ 'CF-Connecting-IP': ip });
  if (key !== undefined) headers.set('Authorization', `Bearer ${key}`);
  const text = body === undefined || typeof body === 'string' ? body : JSON.stringify(body);
  if (text !== undefined) headers.set('Content-Length', String(new TextEncoder().encode(text).length));
  return worker.fetch(new Request(`https://brewia.example${path}`, { method, headers, body: text }), env, fakeCtx);
}

const google = (overrides: Record<string, unknown> = {}) => ({
  provider: 'google', code: 'google-code', codeVerifier: 'v'.repeat(43), redirectUri: 'com.yjn279.brewia:/oauthredirect', ...overrides,
});
const apple = (overrides: Record<string, unknown> = {}) => ({ provider: 'apple', code: 'apple-code', ...overrides });
const GRANTS = [['Google', google()], ['Apple', apple()]] as const;

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString());

// 引き換えの成功の返事。名前とメールアドレスが届いても、使わない。
function tokens(sub: unknown, overrides: Record<string, unknown> = {}): Response {
  const claims = { sub, name: 'ゆい', email: 'yui@example.com' };
  return Response.json({ access_token: 'access', refresh_token: 'refresh', id_token: `${base64url({ alg: 'RS256' })}.${base64url(claims)}.sign`, ...overrides });
}

const signIn = (env: Env, body: unknown, ip?: string) => call(env, 'POST', '/api/session', { body, ip });
const signOut = (env: Env, key?: string) => call(env, 'DELETE', '/api/session', { key });
const deleteAccount = (env: Env, key?: string) => call(env, 'DELETE', '/api/account', { key });
const link = (env: Env, key: string | undefined, body: unknown) => call(env, 'POST', '/api/links', { key, body });
const unlink = (env: Env, key: string | undefined, target: string) => call(env, 'DELETE', `/api/links/${target}`, { key });
const send = (env: Env, key: string | undefined, body: unknown) => call(env, 'POST', '/api/sync', { key, body });
const sync = (env: Env, key: string | undefined, cursor: number, changes: unknown[] = [], format = 1) => send(env, key, { format, cursor, changes });

// ログインして、鍵を返す。
async function login(env: Env, sub: string, grant: object = google()): Promise<string> {
  outside.mockResolvedValueOnce(tokens(sub));
  const response = await signIn(env, grant);
  expect(response.status).toBe(200);
  return (await response.json()).key;
}

const uid = (number: number) => number.toString(16).padStart(32, '0');
const bean = (number: number, name = `豆 ${number}`) => ({ uid: uid(number), kind: 'beans', editedAt: 1000 + number, data: { name } as object | null });

async function sha256Hex(text: string): Promise<string> {
  return Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).toString('hex');
}

function expectCommonHeaders(response: Response) {
  expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
  expect(response.headers.get('Cache-Control')).toBe('no-store');
}

async function expectEmpty(response: Response, status: number) {
  expect(response.status).toBe(status);
  expect(await response.text()).toBe('');
  expectCommonHeaders(response);
}

describe('ログイン', () => {
  it('Google の引換コードを、秘密の値なしで引き換え、鍵を返す', async () => {
    const { env, slots } = fake();
    outside.mockResolvedValueOnce(tokens('1076'));
    const response = await signIn(env, google());
    expect(response.status).toBe(200);
    expectCommonHeaders(response);
    const body = await response.json();
    expect(Object.keys(body)).toEqual(['key']);
    expect(body.key).toMatch(KEY);
    const [name, secret] = body.key.split('.');
    expect(name).toBe(await sha256Hex('google:1076'));
    const [[url, init]] = outside.mock.calls;
    expect([url, init.method]).toEqual(['https://oauth2.googleapis.com/token', 'POST']);
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
      grant_type: 'authorization_code', client_id: GOOGLE_CLIENT_ID, code: 'google-code', code_verifier: 'v'.repeat(43), redirect_uri: 'com.yjn279.brewia:/oauthredirect',
    });
    expect(usedSlots(slots)).toEqual([name]);
    expect([...slots.get(name)!.values.values()]).toEqual([{ links: { google: name }, appleRefreshToken: null, keyHashes: [await sha256Hex(secret)] }]);
  });

  it('Apple の引換コードを、秘密鍵で署名した値を添えて引き換え、鍵を返す', async () => {
    const { env, slots } = fake();
    const [name, secret] = (await login(env, '0012.ab', apple())).split('.');
    expect(name).toBe(await sha256Hex('apple:0012.ab'));
    const [[url, init]] = outside.mock.calls;
    expect([url, init.method]).toEqual(['https://appleid.apple.com/auth/token', 'POST']);
    const { client_secret: clientSecret, ...rest } = Object.fromEntries(init.body as URLSearchParams);
    expect(rest).toEqual({ grant_type: 'authorization_code', client_id: 'com.yjn279.brewia', code: 'apple-code' });
    const [header, claims, signature] = clientSecret.split('.');
    expect(decode(header)).toEqual({ alg: 'ES256', kid: APPLE_KEY_ID });
    const { iat, exp, ...identity } = decode(claims);
    expect(identity).toEqual({ iss: expo.ios.appleTeamId, sub: 'com.yjn279.brewia', aud: 'https://appleid.apple.com' });
    expect(exp - iat).toBe(300);
    expect(Math.abs(iat - Date.now() / 1000)).toBeLessThan(5);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, applePair.publicKey, Buffer.from(signature, 'base64url'), Buffer.from(`${header}.${claims}`))).toBe(true);
    expect([...slots.get(name)!.values.values()]).toEqual([{ links: { apple: name }, appleRefreshToken: 'refresh', keyHashes: [await sha256Hex(secret)] }]);
  });

  it('同じ人は何度ログインしても同じ置き場で、鍵は毎回ちがう。Google と Apple は、番号が同じでも別の置き場になる', async () => {
    const { env, slots } = fake();
    const keys = [await login(env, '1'), await login(env, '1'), await login(env, '1', apple())];
    expect(new Set(keys).size).toBe(3);
    const [first, second, third] = keys.map((key) => key.split('.')[0]);
    expect(first).toBe(second);
    expect(third).not.toBe(first);
    expect(usedSlots(slots)).toEqual([first, third]);
  });

  it.each(GRANTS)('%s がコードを認めなければ 401 で、何も作らない', async (_, grant) => {
    const { env, slots } = fake();
    outside.mockResolvedValueOnce(Response.json({ error: 'invalid_grant' }, { status: 400 }));
    await expectEmpty(await signIn(env, grant), 401);
    expect(slots.size).toBe(0);
  });

  it.each(GRANTS)('%s に届かない・設定の誤り・知らない返事は 502 で、何も作らない', async (_, grant) => {
    const { env, slots } = fake();
    const failures = [
      () => Promise.reject(new TypeError('届かない')),
      async () => Response.json({ error: 'invalid_client' }, { status: 400 }),
      async () => Response.json({ error: 'invalid_client' }, { status: 401 }),
      async () => new Response('<html>', { status: 503 }),
      async () => new Response('<html>'),
      async () => tokens('1', { id_token: undefined }),
      async () => tokens(undefined),
      async () => tokens(''),
    ];
    for (const failure of failures) {
      outside.mockImplementationOnce(failure);
      await expectEmpty(await signIn(env, grant), 502);
    }
    expect(outside).toHaveBeenCalledTimes(failures.length);
    expect(slots.size).toBe(0);
  });

  it('Apple の返事に取り消しのための値がなければ 502 で、何も作らない', async () => {
    const { env, slots } = fake();
    outside.mockResolvedValueOnce(tokens('1', { refresh_token: undefined }));
    await expectEmpty(await signIn(env, apple()), 502);
    expect(slots.size).toBe(0);
  });

  it('Apple の秘密が入っていなければ、Apple のログインだけが 502 で、Google のログイン・同期・削除は動く', async () => {
    const { env } = fake({ APPLE_PRIVATE_KEY: undefined, APPLE_KEY_ID: undefined });
    await expectEmpty(await signIn(env, apple()), 502);
    expect(outside).not.toHaveBeenCalled();
    const key = await login(env, '1');
    expect((await sync(env, key, 0, [bean(1)])).status).toBe(200);
    expect((await deleteAccount(env, key)).status).toBe(204);
  });

  it('決まりから外れた本文は 400 で、どこにも通信しない', async () => {
    const { env } = fake();
    const { redirectUri, ...withoutRedirect } = google();
    const invalid: unknown[] = [
      {}, null, [], '', 'code=x', '{"provider":',
      { ...apple(), provider: 'google' }, { ...google(), provider: 'apple' }, apple({ provider: 'x' }), withoutRedirect,
      apple({ code: '' }), apple({ code: 1 }), apple({ name: 'ゆい' }), google({ codeVerifier: '' }), google({ codeVerifier: null }),
      ...['', 1, 'https://example.com/', 'com.example.app:/oauthredirect', `x${redirectUri}`, 'com.yjn279.brewia.other:/oauthredirect'].map((uri) => google({ redirectUri: uri })),
      apple({ code: 'x'.repeat(4096) }),
    ];
    for (const body of invalid) await expectEmpty(await signIn(env, body), 400);
    expect(outside).not.toHaveBeenCalled();
  });

  it('同じ IP からのログイン・ログアウト・紐付け・外すこと・削除は、合わせて 11 回目から 429、IP が分からなければ 400', async () => {
    const { env } = fake();
    const ip = '192.0.2.1';
    const paths = [['DELETE', '/api/session'], ['DELETE', '/api/account'], ['DELETE', '/api/links/apple'], ['POST', '/api/links']];
    for (let i = 0; i < 2; i++) expect((await signIn(env, {}, ip)).status).toBe(400);
    for (let i = 0; i < 2; i++) for (const [method, path] of paths) expect((await call(env, method, path, { ip })).status).toBe(401);
    await expectEmpty(await signIn(env, google(), ip), 429);
    for (const [method, path] of paths) await expectEmpty(await call(env, method, path, { ip }), 429);
    expect((await worker.fetch(new Request('https://brewia.example/api/session', { method: 'POST' }), env, fakeCtx)).status).toBe(400);
  });
});

describe('同期', () => {
  it('送った記録を、別の端末の鍵で、送った順にそのまま受け取れる', async () => {
    const { env } = fake();
    const [mine, other] = [await login(env, '1'), await login(env, '1')];
    const changes = [
      { uid: 'self', kind: 'people', editedAt: 1, data: { name: 'ゆい 😀' } },
      { uid: uid(1), kind: 'people', editedAt: 2, data: { name: 'けん' } },
      bean(2),
      { uid: uid(3), kind: 'presets', editedAt: 4, data: { name: '朝', pours: [{ start: 0, water: 40 }] } },
      { uid: uid(4), kind: 'brews', editedAt: 5, data: { bean: uid(2), notes: null } },
      { uid: `${uid(4)}.self`, kind: 'tastes', editedAt: 6, data: { strength: -1, bias: 0 } },
      { uid: `${uid(4)}.${uid(1)}`, kind: 'tastes', editedAt: 7, data: null },
    ];
    const sent = await sync(env, mine, 0, changes);
    expect(sent.status).toBe(200);
    expect(sent.headers.get('Content-Type')).toBe('application/json');
    expectCommonHeaders(sent);
    expect(await sent.json()).toEqual({ accepted: true, cursor: 7, news: [], links: ['google'] });
    expect(await (await sync(env, other, 0)).json()).toEqual({ accepted: false, cursor: 7, news: changes, links: ['google'] });
    expect(await (await sync(env, other, 7)).json()).toEqual({ accepted: true, cursor: 7, news: [], links: ['google'] });
  });

  it('cursor より新しい記録があれば、受け取らずに、新しいものをすべて返す', async () => {
    const { env } = fake();
    const [mine, other] = [await login(env, '1'), await login(env, '1')];
    await sync(env, mine, 0, [bean(1), bean(2), bean(3)]);
    const refused = { accepted: false, cursor: 3, news: [bean(2), bean(3)], links: ['google'] };
    expect(await (await sync(env, other, 1, [bean(1, '競合')])).json()).toEqual(refused);
    expect(await (await sync(env, other, 1)).json()).toEqual(refused);
    expect(await (await sync(env, other, 3, [bean(1, '取り込んだあと')])).json()).toEqual({ accepted: true, cursor: 4, news: [], links: ['google'] });
  });

  it('上書きすると続き番号が進み、最後の中身だけが、新しい番号の順で残る', async () => {
    const { env } = fake();
    const key = await login(env, '1');
    await sync(env, key, 0, [bean(1), bean(2)]);
    expect((await (await sync(env, key, 2, [bean(2, '直した')])).json()).cursor).toBe(3);
    expect((await (await sync(env, key, 3, [bean(1, '1 回目'), bean(1, '2 回目')])).json()).cursor).toBe(5);
    expect(await (await sync(env, key, 0)).json()).toEqual({ accepted: false, cursor: 5, news: [bean(2, '直した'), bean(1, '2 回目')], links: ['google'] });
  });

  it('消した印は消えずに残り、ほかの端末に届く', async () => {
    const { env } = fake();
    const [mine, other] = [await login(env, '1'), await login(env, '1')];
    await sync(env, mine, 0, [bean(1)]);
    const deleted = { ...bean(1), editedAt: 2000, data: null };
    await sync(env, mine, 1, [deleted]);
    await sync(env, mine, 2, [bean(2)]);
    for (const cursor of [0, 1]) expect((await (await sync(env, other, cursor)).json()).news).toEqual([deleted, bean(2)]);
  });

  it('1 件でも形が誤っていれば 400 で、1 件も入らない', async () => {
    const { env } = fake();
    const key = await login(env, '1');
    const wrong = [
      null, 'x', [], {}, { ...bean(2), extra: 1 }, { uid: uid(2), kind: 'beans', editedAt: 1 },
      { ...bean(2), kind: 'invites' }, { ...bean(2), kind: 1 },
      ...['', 'self', '2', uid(2).toUpperCase().replace('2', 'A'), `${uid(2)}0`, `${uid(2)}.${uid(3)}`, `${uid(2)}\n`, 2, null].map((id) => ({ ...bean(2), uid: id })),
      { ...bean(2), kind: 'tastes' }, { ...bean(2), kind: 'tastes', uid: `self.${uid(2)}` },
      ...[-1, 1.5, '1', null].map((editedAt) => ({ ...bean(2), editedAt })),
      ...['x', 1, [], true].map((data) => ({ ...bean(2), data })),
    ];
    for (const change of wrong) await expectEmpty(await sync(env, key, 0, [bean(1), change]), 400);
    const valid = { format: 1, cursor: 0, changes: [] };
    for (const body of [
      '', 'x', '[]', null, {}, { cursor: 0, changes: [] }, { ...valid, extra: 1 }, { ...valid, format: '1' }, { ...valid, format: -1 },
      { ...valid, cursor: -1 }, { ...valid, cursor: 0.5 }, { ...valid, cursor: null }, { ...valid, changes: {} }, { ...valid, changes: null },
    ]) await expectEmpty(await send(env, key, body), 400);
    expect(await (await sync(env, key, 0)).json()).toEqual({ accepted: true, cursor: 0, news: [], links: ['google'] });
  });

  it('書いている途中で失敗したら、1 件も入らない', async () => {
    const { env, slots } = fake();
    const key = await login(env, '1');
    const { db } = slots.get(key.split('.')[0])!;
    const { prepare } = db;
    let writes = 0;
    jest.spyOn(db, 'prepare').mockImplementation((query) => {
      if (query.startsWith('INSERT') && ++writes === 3) throw new Error('書けない');
      return prepare.call(db, query);
    });
    await expectEmpty(await sync(env, key, 0, [bean(1), bean(2), bean(3)]), 500);
    expect(await (await sync(env, key, 0)).json()).toEqual({ accepted: true, cursor: 0, news: [], links: ['google'] });
  });

  it('自分より新しい format で書かれた記録があれば 409 で、受け取らない', async () => {
    const { env } = fake();
    const key = await login(env, '1');
    await sync(env, key, 0, [bean(1)], 1);
    expect((await sync(env, key, 1, [], 2)).status).toBe(200);
    expect((await sync(env, key, 1, [], 1)).status).toBe(200);
    await sync(env, key, 1, [bean(2)], 2);
    for (const cursor of [0, 2]) await expectEmpty(await sync(env, key, cursor, [bean(3)], 1), 409);
    expect(await (await sync(env, key, 2, [bean(1, '新しい版')], 2)).json()).toEqual({ accepted: true, cursor: 3, news: [], links: ['google'] });
  });

  it('cursor がいまの続き番号より大きければ 400 で、受け取らない', async () => {
    const { env } = fake();
    const key = await login(env, '1');
    await expectEmpty(await sync(env, key, 1), 400);
    await sync(env, key, 0, [bean(1)]);
    await expectEmpty(await sync(env, key, 2, [bean(2)]), 400);
    expect(await (await sync(env, key, 1)).json()).toEqual({ accepted: true, cursor: 1, news: [], links: ['google'] });
  });

  it('置き場が 20 MB を超えたら、記録を受け取らずに 413。読むことと、ログアウト・削除はできる', async () => {
    const { env, slots } = fake();
    const [mine, other] = [await login(env, '1'), await login(env, '1')];
    const slot = slots.get(mine.split('.')[0])!;
    slot.size = 20 * 1024 * 1024;
    expect((await sync(env, mine, 0, [bean(1)])).status).toBe(200);
    slot.size += 1;
    await expectEmpty(await sync(env, mine, 1, [bean(2)]), 413);
    expect(await (await sync(env, mine, 1)).json()).toEqual({ accepted: true, cursor: 1, news: [], links: ['google'] });
    expect(await (await sync(env, other, 0, [bean(2)])).json()).toEqual({ accepted: false, cursor: 1, news: [bean(1)], links: ['google'] });
    expect((await signOut(env, mine)).status).toBe(204);
    expect((await deleteAccount(env, other)).status).toBe(204);
  });

  it('1 回に 200 件、1 件の data は 64 KB、本文は 1 MB まで', async () => {
    const { env } = fake();
    const key = await login(env, '1');
    const many = Array.from({ length: 201 }, (_, i) => bean(i + 1));
    await expectEmpty(await sync(env, key, 0, many), 400);
    expect((await sync(env, key, 0, many.slice(0, 200))).status).toBe(200);

    // 大きさは、文字の数ではなくバイトで数える。{"a":""} が 8 バイト、「あ」が 3 バイト。
    const wide = (number: number, bytes: number) => ({ ...bean(number), data: { a: `${'あ'.repeat(Math.floor((bytes - 8) / 3))}${'a'.repeat((bytes - 8) % 3)}` } });
    expect((await sync(env, key, 200, [wide(1, 64 * 1024)])).status).toBe(200);
    await expectEmpty(await sync(env, key, 201, [wide(1, 64 * 1024 + 1)]), 400);

    const body = { format: 1, cursor: 201, changes: Array.from({ length: 17 }, (_, i) => wide(i + 1, 60000)) };
    const room = 1024 * 1024 - new TextEncoder().encode(JSON.stringify(body)).length;
    const full = JSON.stringify(body).replace('{', `{${' '.repeat(room)}`);
    await expectEmpty(await send(env, key, full.replace('{', '{ ')), 400);
    expect((await send(env, key, full)).status).toBe(200);
  });

  it('Content-Length が無い本文は 400', async () => {
    const { env } = fake();
    const headers = { 'CF-Connecting-IP': anyIp(), Authorization: `Bearer ${await login(env, '1')}` };
    const request = new Request('https://brewia.example/api/sync', { method: 'POST', headers, body: JSON.stringify({ format: 1, cursor: 0, changes: [] }) });
    await expectEmpty(await worker.fetch(request, env, fakeCtx), 400);
  });

  it('同じ IP からは 61 回目から 429', async () => {
    const { env } = fake();
    const ip = '192.0.2.1';
    for (let i = 0; i < 60; i++) expect((await call(env, 'POST', '/api/sync', { ip })).status).toBe(401);
    await expectEmpty(await call(env, 'POST', '/api/sync', { ip }), 429);
  });
});

describe('鍵', () => {
  it('無効な鍵は、どの口でも 401 で、何も作らず、だれの記録も変わらない', async () => {
    const { env, slots } = fake();
    const [mine, other] = [await login(env, '1'), await login(env, '2')];
    await sync(env, mine, 0, [bean(1)]);
    const [name, secret] = mine.split('.');
    const [otherName, otherSecret] = other.split('.');
    const refused = [
      undefined, '', 'x', name, secret, `${mine}x`, `${name.toUpperCase()}.${secret}`,
      `${name}.${otherSecret}`, `${otherName}.${secret}`, `${name}.${'A'.repeat(43)}`, `${'0'.repeat(64)}.${secret}`,
    ];
    for (const key of refused) {
      for (const response of [
        await signOut(env, key), await deleteAccount(env, key), await sync(env, key, 0, [bean(2)]), await send(env, key, 'x'), await unlink(env, key, 'google'), await link(env, key, { key: mine, cursor: 1 }),
      ]) await expectEmpty(response, 401);
    }
    for (const [slotName, slot] of slots) expect(isEmpty(slot)).toBe(![name, otherName].includes(slotName));
    expect((await (await sync(env, mine, 0)).json()).news).toEqual([bean(1)]);
    expect((await (await sync(env, other, 0)).json()).news).toEqual([]);
  });

  it('ログアウトすると、その鍵だけが無効になり、記録は残る', async () => {
    const { env } = fake();
    const [mine, other] = [await login(env, '1'), await login(env, '1')];
    await sync(env, mine, 0, [bean(1)]);
    await expectEmpty(await signOut(env, mine), 204);
    for (const response of [await signOut(env, mine), await sync(env, mine, 0), await deleteAccount(env, mine)]) await expectEmpty(response, 401);
    expect((await (await sync(env, other, 0)).json()).news).toEqual([bean(1)]);
    await signOut(env, other);
    expect((await (await sync(env, await login(env, '1'), 0)).json()).news).toEqual([bean(1)]);
  });

  it('置き場に、鍵そのものも、名前もメールアドレスも置かない', async () => {
    const { env, slots } = fake();
    const keys = [await login(env, '1'), await login(env, '1', apple())];
    const saved = JSON.stringify([...slots.values()].map(({ values }) => [...values]));
    for (const text of [...keys.map((key) => key.split('.')[1]), 'ゆい', 'yui@example.com', 'access']) expect(saved).not.toContain(text);
  });
});

describe('アカウントの削除', () => {
  it('Google のログインなら、どこにも伝えずに、置き場を空にし、全部の鍵を無効にする。ほかの人の記録は残る', async () => {
    const { env, slots } = fake();
    const [mine, second, other] = [await login(env, '1'), await login(env, '1'), await login(env, '2')];
    await sync(env, mine, 0, [bean(1)]);
    await sync(env, other, 0, [bean(2)]);
    outside.mockClear();
    await expectEmpty(await deleteAccount(env, second), 204);
    expect(outside).not.toHaveBeenCalled();
    expect(isEmpty(slots.get(mine.split('.')[0])!)).toBe(true);
    for (const key of [mine, second]) for (const response of [await sync(env, key, 0), await signOut(env, key), await deleteAccount(env, key)]) await expectEmpty(response, 401);
    expect((await (await sync(env, other, 0)).json()).news).toEqual([bean(2)]);
    expect(await (await sync(env, await login(env, '1'), 0, [bean(3)])).json()).toEqual({ accepted: true, cursor: 1, news: [], links: ['google'] });
  });

  it('Apple のログインなら、最後に受け取った値で取り消しを伝えてから、置き場を空にする', async () => {
    const { env, slots } = fake();
    const key = await login(env, '1', apple());
    outside.mockResolvedValueOnce(tokens('1', { refresh_token: 'latest' }));
    await signIn(env, apple());
    outside.mockClear();
    outside.mockImplementationOnce(async () => {
      expect(isEmpty(slots.get(key.split('.')[0])!)).toBe(false);
      return new Response(null);
    });
    await expectEmpty(await deleteAccount(env, key), 204);
    const [[url, init]] = outside.mock.calls;
    expect([url, init.method]).toEqual(['https://appleid.apple.com/auth/revoke', 'POST']);
    const { client_secret: clientSecret, ...rest } = Object.fromEntries(init.body as URLSearchParams);
    expect(rest).toEqual({ client_id: 'com.yjn279.brewia', token: 'latest', token_type_hint: 'refresh_token' });
    expect(decode(clientSecret.split('.')[1]).sub).toBe('com.yjn279.brewia');
    expect(isEmpty(slots.get(key.split('.')[0])!)).toBe(true);
    await expectEmpty(await sync(env, key, 0), 401);
  });

  it('Apple に渡した値がすでに無効でも、取り消し済みとして削除する', async () => {
    const { env, slots } = fake();
    const key = await login(env, '1', apple());
    outside.mockResolvedValueOnce(Response.json({ error: 'invalid_grant' }, { status: 400 }));
    await expectEmpty(await deleteAccount(env, key), 204);
    expect(isEmpty(slots.get(key.split('.')[0])!)).toBe(true);
  });

  it('Apple を待つあいだに別の端末がログインしたら、何も消さずに 502 で、もう一度試すと消える', async () => {
    const { env, slots } = fake();
    const key = await login(env, '1', apple());
    await sync(env, key, 0, [bean(1)]);
    let added = '';
    outside.mockImplementationOnce(async () => {
      outside.mockResolvedValueOnce(tokens('1', { refresh_token: 'latest' }));
      added = (await (await signIn(env, apple())).json()).key;
      return new Response(null);
    });
    await expectEmpty(await deleteAccount(env, key), 502);
    for (const valid of [key, added]) expect((await (await sync(env, valid, 0)).json()).news).toEqual([bean(1)]);
    outside.mockResolvedValueOnce(new Response(null));
    await expectEmpty(await deleteAccount(env, key), 204);
    expect((outside.mock.lastCall![1].body as URLSearchParams).get('token')).toBe('latest');
    expect(isEmpty(slots.get(key.split('.')[0])!)).toBe(true);
  });

  it('Apple を待つあいだにその鍵がログアウトしたら、何も消さずに 401', async () => {
    const { env } = fake();
    const [key, other] = [await login(env, '1', apple()), await login(env, '1', apple())];
    await sync(env, key, 0, [bean(1)]);
    outside.mockImplementationOnce(async () => {
      await signOut(env, key);
      return new Response(null);
    });
    await expectEmpty(await deleteAccount(env, key), 401);
    expect((await (await sync(env, other, 0)).json()).news).toEqual([bean(1)]);
  });

  it('Apple へ取り消しを伝えられなければ 502 で、何も消えず、もう一度試せる', async () => {
    const { env } = fake();
    const key = await login(env, '1', apple());
    await sync(env, key, 0, [bean(1)]);
    for (const failure of [
      () => Promise.reject(new TypeError('届かない')),
      async () => Response.json({ error: 'invalid_client' }, { status: 400 }),
      async () => new Response(null, { status: 503 }),
    ]) {
      outside.mockImplementationOnce(failure);
      await expectEmpty(await deleteAccount(env, key), 502);
      expect((await (await sync(env, key, 0)).json()).news).toEqual([bean(1)]);
    }
    outside.mockResolvedValueOnce(new Response(null));
    expect((await deleteAccount(env, key)).status).toBe(204);
  });
});

describe('紐付け', () => {
  const accountOf = (key: string) => key.split('.')[0];
  const read = async (env: Env, key: string) => (await sync(env, key, 0)).json() as Promise<{ cursor: number; news: unknown[]; links: string[] }>;

  /** アプリと同じ順に、相手のアカウントの記録を受け取り、いまのアカウントへ送り終えてから、紐付ける。 */
  async function join(env: Env, key: string, sub: string, grant: object): Promise<Response> {
    const other = await login(env, sub, grant);
    const theirs = await read(env, other);
    if (theirs.news.length > 0) expect((await sync(env, key, (await read(env, key)).cursor, theirs.news)).status).toBe(200);
    return link(env, key, { key: other, cursor: theirs.cursor });
  }

  /** Google のアカウントに、記録を 1 件持つ Apple のアカウントを紐付けたところ。 */
  async function linked() {
    const world = fake();
    const { env } = world;
    const [mine, old] = [await login(env, '1'), await login(env, '1', apple())];
    await sync(env, mine, 0, [bean(1)]);
    await sync(env, old, 0, [bean(2)]);
    await expectEmpty(await join(env, mine, '1', apple()), 204);
    outside.mockClear();
    return { ...world, mine, old };
  }

  it.each([['Google に Apple', google(), apple()], ['Apple に Google', apple(), google()]])('%s を紐付けると、どちらでも同じアカウントに入り、同じ記録が出る。もとの置き場は消え、その鍵は使えない', async (_, first, second) => {
    const { env, slots } = fake();
    const [mine, old] = [await login(env, '1', first), await login(env, '2', second)];
    await sync(env, mine, 0, [bean(1)]);
    await sync(env, old, 0, [bean(2)]);
    await expectEmpty(await join(env, mine, '2', second), 204);
    for (const key of [mine, await login(env, '1', first), await login(env, '2', second)]) {
      expect(accountOf(key)).toBe(accountOf(mine));
      const { news, links } = await read(env, key);
      expect(news).toEqual([bean(1), bean(2)]);
      expect([...links].sort()).toEqual(['apple', 'google']);
    }
    await expectEmpty(await sync(env, old, 0), 401);
    expect(usedSlots(slots).sort()).toEqual([accountOf(mine), `link:${accountOf(old)}`].sort());
  });

  it('記録のない相手も、いちどもログインしていない相手も紐付けられる', async () => {
    const { env } = fake();
    const mine = await login(env, '1');
    await sync(env, mine, 0, [bean(1)]);
    await expectEmpty(await join(env, mine, '1', apple()), 204);
    expect(await read(env, await login(env, '1', apple()))).toMatchObject({ news: [bean(1)], links: ['google', 'apple'] });
  });

  it('links を持たない値で置かれたアカウントも、同じ鍵のまま同期でき、紐付けられる', async () => {
    const { env, slots } = fake();
    const keys = [await login(env, '1'), await login(env, '1', apple())];
    for (const key of keys) {
      const { values } = slots.get(accountOf(key))!;
      const { links: _, ...rest } = values.get('login') as Record<string, unknown>;
      values.set('login', rest);
    }
    expect((await read(env, keys[0])).links).toEqual(['google']);
    expect((await read(env, keys[1])).links).toEqual(['apple']);
    expect(accountOf(await login(env, '1'))).toBe(accountOf(keys[0]));
    await expectEmpty(await join(env, keys[0], '1', apple()), 204);
    expect(accountOf(await login(env, '1', apple()))).toBe(accountOf(keys[0]));
  });

  it('相手のアカウントに、受け取り終えていない記録があれば 409 で、何も変わらない', async () => {
    const { env } = fake();
    const [mine, other] = [await login(env, '1'), await login(env, '1', apple())];
    await sync(env, other, 0, [bean(2)]);
    for (const cursor of [0, 2]) await expectEmpty(await link(env, mine, { key: other, cursor }), 409);
    expect(await read(env, other)).toMatchObject({ news: [bean(2)], links: ['apple'] });
    expect((await read(env, mine)).links).toEqual(['google']);
    expect(accountOf(await login(env, '1', apple()))).toBe(accountOf(other));
  });

  it('同じ種類の相手がもう紐付いているか、相手のアカウントに 2 つ紐付いていれば 409 で、だれの記録も変わらない', async () => {
    const { env, mine } = await linked();
    const [second, same] = [await login(env, '2', apple()), await login(env, '1', apple())];
    const third = await login(env, '3');
    for (const key of [second, third]) await sync(env, key, 0, [bean(3)]);
    await expectEmpty(await link(env, mine, { key: second, cursor: 1 }), 409);
    await expectEmpty(await link(env, mine, { key: same, cursor: 2 }), 409);
    await expectEmpty(await link(env, mine, { key: mine, cursor: 2 }), 409);
    await expectEmpty(await link(env, third, { key: mine, cursor: 2 }), 409);
    expect((await read(env, mine)).news).toEqual([bean(1), bean(2)]);
    for (const key of [second, third]) expect((await read(env, key)).news).toEqual([bean(3)]);
  });

  it('紐付ける相手の鍵が無効なら 409、本文の形が違えば 400 で、何も変わらない', async () => {
    const { env } = fake();
    const [mine, other] = [await login(env, '1'), await login(env, '1', apple())];
    for (const key of [`${accountOf(other)}.${'A'.repeat(43)}`, `${accountOf(other)}.${mine.split('.')[1]}`, `${'0'.repeat(64)}.${'A'.repeat(43)}`]) await expectEmpty(await link(env, mine, { key, cursor: 0 }), 409);
    const valid = { key: other, cursor: 0 };
    for (const body of ['', 'x', null, [], {}, { key: other }, { ...valid, extra: 1 }, { ...valid, key: 1 }, { ...valid, key: accountOf(other) }, { ...valid, key: `link:${other}` }, { ...valid, cursor: '0' }, { ...valid, cursor: -1 }]) {
      await expectEmpty(await link(env, mine, body), 400);
    }
    expect((await read(env, mine)).links).toEqual(['google']);
    expect((await read(env, other)).links).toEqual(['apple']);
  });

  it.each([['もとのアカウント名の相手', 'google', google(), apple()], ['あとから紐付けた相手', 'apple', apple(), google()]])('%sを外すと、送った鍵と残りの相手はそのままで、ほかの鍵は無効になり、外した相手は、何度ログインしても新しい別のアカウントに入る', async (_, target, removed, kept) => {
    const { env, mine } = await linked();
    const others = [await login(env, '1', removed), await login(env, '1', kept)];
    outside.mockResolvedValueOnce(new Response(null));
    await expectEmpty(await unlink(env, mine, target), 204);
    outside.mockReset();
    for (const key of others) await expectEmpty(await sync(env, key, 0), 401);
    expect(accountOf(await login(env, '1', kept))).toBe(accountOf(mine));
    expect((await read(env, mine)).links).toEqual([target === 'apple' ? 'google' : 'apple']);
    const alone = [await login(env, '1', removed), await login(env, '1', removed)];
    expect(accountOf(alone[0])).toBe(accountOf(alone[1]));
    expect(accountOf(alone[0])).not.toBe(accountOf(mine));
    expect(await read(env, alone[0])).toEqual({ accepted: true, cursor: 0, news: [], links: [target] });
    // 外した相手の新しいアカウントを削除しても、もとのアカウントには入れない
    await sync(env, alone[0], 0, [bean(3)]);
    outside.mockResolvedValueOnce(new Response(null));
    await expectEmpty(await deleteAccount(env, alone[0]), 204);
    outside.mockReset();
    const again = await login(env, '1', removed);
    expect(accountOf(again)).not.toBe(accountOf(mine));
    expect((await read(env, again)).news).toEqual([]);
    // もう一度紐付けられる
    await expectEmpty(await join(env, mine, '1', removed), 204);
    expect(accountOf(await login(env, '1', removed))).toBe(accountOf(mine));
    expect((await read(env, mine)).news).toEqual([bean(1), bean(2)]);
  });

  it('最後の 1 つは 409 で外せず、Apple にも伝えない。紐付いていない相手を外すと、何もせずに 204', async () => {
    const { env } = fake();
    const [mine, other] = [await login(env, '1'), await login(env, '1', apple())];
    outside.mockClear();
    await expectEmpty(await unlink(env, mine, 'google'), 409);
    await expectEmpty(await unlink(env, mine, 'apple'), 204);
    await expectEmpty(await unlink(env, other, 'apple'), 409);
    for (const target of ['x', accountOf(mine)]) await expectEmpty(await unlink(env, mine, target), 404);
    expect(outside).not.toHaveBeenCalled();
    for (const [key, provider] of [[mine, 'google'], [other, 'apple']]) expect((await read(env, key)).links).toEqual([provider]);
  });

  it('2 台が同時に別々の相手を外しても、1 つは残る', async () => {
    const { env, mine } = await linked();
    outside.mockImplementationOnce(async () => {
      await expectEmpty(await unlink(env, mine, 'google'), 204);
      return new Response(null);
    });
    await expectEmpty(await unlink(env, mine, 'apple'), 502);
    expect((await read(env, mine)).links).toEqual(['apple']);
  });

  it('Apple を外すときは、先に Apple へ取り消しを伝える。伝えられなければ 502 で、紐付いたまま。もう取り消されていれば、そのまま外す', async () => {
    const { env, mine } = await linked();
    outside.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expectEmpty(await unlink(env, mine, 'apple'), 502);
    expect((await read(env, mine)).links).toEqual(['google', 'apple']);
    outside.mockResolvedValueOnce(Response.json({ error: 'invalid_grant' }, { status: 400 }));
    await expectEmpty(await unlink(env, mine, 'apple'), 204);
    expect((outside.mock.lastCall![1].body as URLSearchParams).get('token')).toBe('refresh');
    outside.mockClear();
    await expectEmpty(await deleteAccount(env, mine), 204);
    expect(outside).not.toHaveBeenCalled();
  });

  it('Google でログインし直しても、Apple へ取り消しを伝えるための値は残り、アカウントの削除で伝える。両方の紐付けも消える', async () => {
    const { env, slots, mine } = await linked();
    const key = await login(env, '1');
    outside.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expectEmpty(await deleteAccount(env, key), 502);
    expect((await read(env, mine)).links).toEqual(['google', 'apple']);
    outside.mockResolvedValueOnce(new Response(null));
    await expectEmpty(await deleteAccount(env, key), 204);
    expect((outside.mock.lastCall![1].body as URLSearchParams).get('token')).toBe('refresh');
    expect(usedSlots(slots)).toEqual([]);
    const keys = [await login(env, '1', apple()), await login(env, '1')];
    expect(accountOf(keys[0])).not.toBe(accountOf(keys[1]));
    for (const fresh of keys) expect((await read(env, fresh)).news).toEqual([]);
  });

  it('Google を外したあとの 2 つのアカウントは、片方を削除しても、もう片方に残る', async () => {
    const { env, mine } = await linked();
    await expectEmpty(await unlink(env, mine, 'google'), 204);
    const alone = await login(env, '1');
    await sync(env, alone, 0, [bean(3)]);
    outside.mockResolvedValueOnce(new Response(null));
    await expectEmpty(await deleteAccount(env, mine), 204);
    expect(accountOf(await login(env, '1'))).toBe(accountOf(alone));
    expect((await read(env, alone)).news).toEqual([bean(3)]);
    expect((await read(env, await login(env, '1', apple()))).news).toEqual([]);
  });

  it('紐付けたあとも、ほかの人のログインは、別のアカウントに入る', async () => {
    const { env, mine } = await linked();
    for (const [sub, grant] of [['2', google()], ['2', apple()]] as const) {
      const other = await login(env, sub, grant);
      expect(accountOf(other)).not.toBe(accountOf(mine));
      expect((await read(env, other)).news).toEqual([]);
    }
  });
});

// どの処理が、どこで重なっても止まっても、相手と、その相手が入るアカウントが食い違わないこと。
describe('重なりと停止', () => {
  type World = Awaited<ReturnType<typeof separate>>;
  const accountOf = (key: string) => key.split('.')[0];
  const enter = async (env: Env, grant: object) => (await (await signIn(env, grant)).json()).key as string;
  const beansOf = ({ db }: Slot) => (db.prepare(`SELECT uid FROM records WHERE data <> 'null' ORDER BY uid`).all() as { uid: string }[]).map((row) => row.uid);
  // Apple に、まだ取り消していないログインがあるか
  let isAuthorized: boolean;
  // 引換コードがそのまま利用者の番号になる
  beforeEach(() => {
    let last = 0;
    outside.mockImplementation(async (url, { body }) => {
      if (url.includes('apple')) isAuthorized = !url.endsWith('/revoke');
      return url.endsWith('/revoke') ? new Response(null) : tokens((body as URLSearchParams).get('code'), { refresh_token: `refresh ${last += 1}` });
    });
  });

  /** 同じ人の Google と Apple のアカウント。Apple の記録は、Google へ送り終えている。third は、もう 1 つの Google のアカウントの鍵。 */
  async function separate() {
    const world = fake({ SESSION_LIMITER: fakeLimiter(100) });
    const { env } = world;
    const [mine, other, third] = [await enter(env, google()), await enter(env, apple()), await enter(env, google({ code: 'third' }))];
    for (const key of [mine, other]) await sync(env, key, 0, [bean(1), bean(2)]);
    return { ...world, mine, other, third };
  }
  /** 両方を紐付けたアカウント。mine と other は、別の iPhone の鍵。 */
  async function together() {
    const world = await separate();
    await expectEmpty(await link(world.env, world.mine, { key: world.other, cursor: 2 }), 204);
    return { ...world, other: await enter(world.env, apple()) };
  }
  /** 紐付けたあとに Google を外し、まだ Google でログインしていないアカウント。 */
  async function apart() {
    const world = await together();
    await expectEmpty(await unlink(world.env, world.mine, 'google'), 204);
    return world;
  }

  const acts = {
    'Google でログイン': ({ env }) => signIn(env, google()),
    'Apple でログイン': ({ env }) => signIn(env, apple()),
    '紐付け': ({ env, mine, other }) => link(env, mine, { key: other, cursor: 2 }),
    '逆向きの紐付け': ({ env, mine, other }) => link(env, other, { key: mine, cursor: 2 }),
    'Apple のアカウントへの、別の Google の紐付け': ({ env, other, third }) => link(env, other, { key: third, cursor: 0 }),
    'Google を外す': ({ env, mine }) => unlink(env, mine, 'google'),
    'Apple を外す': ({ env, mine }) => unlink(env, mine, 'apple'),
    'Apple の紐付け直し': async ({ env, mine }) => link(env, mine, { key: await enter(env, apple()), cursor: 0 }),
    '削除': ({ env, mine }) => deleteAccount(env, mine),
    'もう 1 つの鍵での削除': ({ env, other }) => deleteAccount(env, other),
  } satisfies Record<string, (world: World) => Promise<Response>>;
  type Act = keyof typeof acts;

  /** どのアカウントの相手も、ログインするとそのアカウントに入り、どの道しるべも、その相手が紐付いているアカウントを指す。Apple に取り消しを伝えていなければ、Apple が紐付いたアカウントがある。 */
  function expectWhole({ slots }: World) {
    const claims = [...slots].flatMap(([account, { values }]) => Object.values((values.get('login') as { links: Record<string, string> } | undefined)?.links ?? {}).map((name) => [name, account]));
    const leads = (name: string) => slots.get(`link:${name}`)?.values.get('destination');
    for (const [name, account] of claims) expect(leads(name) ?? name).toBe(account);
    expect(new Set(claims.map(([name]) => name)).size).toBe(claims.length);
    if (isAuthorized) expect([...slots.values()].some(({ values }) => (values.get('login') as { links: { apple?: string } } | undefined)?.links.apple)).toBe(true);
    for (const name of usedSlots(slots)) if (name.startsWith('link:')) expect(claims).toContainEqual([name.slice('link:'.length), leads(name.slice('link:'.length))]);
  }

  const names = Object.keys(acts) as Act[];
  it.each([['別々のアカウント', separate], ['両方を紐付けたアカウント', together], ['片方を外したアカウント', apart]].flatMap(([label, prepare]) => names.flatMap((main) => names.map((other) => [label, main, other, prepare] as [string, Act, Act, () => Promise<World>]))))('%s で、「%s」のどの段階に「%s」が重なっても、相手と入る先は食い違わず、削除しない限り記録は残る', async (_, main, other, prepare) => {
    for (let at = 1; ; at += 1) {
      const world = await prepare();
      let second: Promise<Response> | undefined;
      let calls = 0;
      world.hooks.reach = async () => {
        if (second !== undefined || (calls += 1) !== at) return;
        second = acts[other](world);
        // もう一方が終わるか、待たされるまで進める
        for (let turns = 0; turns < 20; turns += 1) await new Promise(setImmediate);
      };
      const statuses = [(await acts[main](world)).status];
      if (second === undefined) return;
      statuses.push((await second).status);
      for (const status of statuses) expect([200, 204, 401, 409, 502]).toContain(status);
      expectWhole(world);
      if (!`${main}${other}`.includes('削除')) expect([...world.slots.values()].filter(({ values }) => values.has('login')).map(beansOf)).toContainEqual([uid(1), uid(2)]);
    }
  });

  it('ログインは、アカウントの置き場に届かなければ失敗し、道しるべを変えない。次は、もとのアカウントに入る', async () => {
    const world = await separate();
    let calls = 0;
    world.hooks.reach = async () => { if ((calls += 1) === 2) throw new Error('止まった'); };
    await expectEmpty(await signIn(world.env, apple()), 500);
    expect(usedSlots(world.slots).sort()).toEqual([world.mine, world.other, world.third].map(accountOf).sort());
    expect(accountOf(await enter(world.env, apple()))).toBe(accountOf(world.other));
  });

  it.each<[Act, () => Promise<World>]>([['紐付け', separate], ['Google を外す', together], ['Apple を外す', together], ['削除', together]])('「%s」のどの段階で止まっても、記録は消えず、やり直すと終わる', async (act, prepare) => {
    for (let at = 1; ; at += 1) {
      const world = await prepare();
      const { env, slots, hooks, mine } = world;
      let calls = 0;
      hooks.reach = async () => { if ((calls += 1) >= at) throw new Error('止まった'); };
      const done = await acts[act](world).then(({ status }) => (status === 500 ? null : status));
      hooks.reach = async () => {};
      if (done === null) {
        expect(beansOf(slots.get(accountOf(mine))!)).toEqual([uid(1), uid(2)]);
        await expectEmpty(await (act === '紐付け' ? link(env, mine, { key: await enter(env, apple()), cursor: slots.get(accountOf(world.other))!.values.has('login') ? beansOf(slots.get(accountOf(world.other))!).length : 0 }) : acts[act](world)), 204);
      } else expect(done).toBe(204);
      expectWhole(world);
      if (act === '削除') expect(usedSlots(slots)).toEqual([accountOf(world.third)]);
      else expect(beansOf(slots.get(accountOf(mine))!)).toEqual([uid(1), uid(2)]);
      if (act === '紐付け') for (const grant of [google(), apple()]) expect(accountOf(await enter(env, grant))).toBe(accountOf(mine));
      if (done !== null) return;
    }
  });
});

describe('失敗の記録', () => {
  const [warn, error] = [() => reports[0], () => reports[1]];
  const SECRET = 'SECRET-code-0123456789';

  it('相手のサービスの失敗（502）は、道筋・種類・状態だけを記録し、例外の文・コード・URL は入らない', async () => {
    const { env } = fake();
    outside.mockRejectedValueOnce(new TypeError(`https://oauth2.googleapis.com/token?code=${SECRET} に届かない`));
    const ip = '203.0.113.99';
    await expectEmpty(await signIn(env, google({ code: SECRET }), ip), 502);
    expect(error().mock.calls).toEqual([[{ route: 'sign_in', kind: 'failure', status: 502 }]]);
    expect(warn()).not.toHaveBeenCalled();
    expect(JSON.stringify(reports.map((report) => report.mock.calls))).not.toMatch(new RegExp(`${SECRET}|googleapis|${ip}|brewia.example`));
  });

  it('上限に当たったこと（429・413）を、warn に記録する', async () => {
    const { env, slots } = fake();
    const key = await login(env, '1');
    slots.get(key.split('.')[0])!.size = 20 * 1024 * 1024 + 1;
    await expectEmpty(await sync(env, key, 0, [bean(1)]), 413);
    const ip = '203.0.113.98';
    for (let i = 0; i < 60; i++) await call(env, 'POST', '/api/sync', { key, ip });
    await expectEmpty(await call(env, 'POST', '/api/sync', { key, ip }), 429);
    expect(warn().mock.calls).toEqual([
      [{ route: 'sync', kind: 'limit', status: 413 }],
      [{ route: 'sync', kind: 'limit', status: 429 }],
    ]);
    expect(error()).not.toHaveBeenCalled();
  });

  it('記録しない状態（200・204・400・401・404・409）は、何も書かない', async () => {
    const { env } = fake();
    const key = await login(env, '1');
    await call(env, 'POST', '/api/sync', { key, body: 'x' });
    await call(env, 'POST', '/api/sync', { key: `${key}x` });
    await call(env, 'GET', '/api/nothing');
    expect((await sync(env, key, 0)).status).toBe(200);
    for (const report of reports) expect(report).not.toHaveBeenCalled();
  });

  it('想定外の例外は、型の名前だけを記録して 500 を返し、鍵・URL・文は入らない', async () => {
    const key = `${'a'.repeat(64)}.${'B'.repeat(43)}`;
    const env = fakeEnv({
      SYNC_LIMITER: fakeLimiter(60),
      ACCOUNTS: { getByName: () => { throw new RangeError(`置き場 ${key} が壊れた https://brewia.example/api/sync`); } },
    });
    await expectEmpty(await call(env, 'POST', '/api/sync', { key, ip: '203.0.113.97' }), 500);
    expect(error().mock.calls).toEqual([[{ route: 'sync', kind: 'exception', status: 500, error: 'RangeError' }]]);
    expect(JSON.stringify(error().mock.calls)).not.toMatch(/aaaa|BBBB|brewia|203\.0/);
  });
});
