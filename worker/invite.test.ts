import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { themes } from '../src/theme/tokens';
import worker, { type Env, Invite } from './index';

// Durable Object の土台は、受け取った ctx を持つだけ。
jest.mock('cloudflare:workers', () => ({
  DurableObject: class {
    ctx: unknown;
    constructor(ctx: unknown) {
      this.ctx = ctx;
    }
  },
}), { virtual: true });

const START = Date.parse('2026-12-24T00:00:00Z');
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const SECRET = /^[A-Za-z0-9_-]{43}$/;

let clock: jest.SpyInstance;
beforeEach(() => {
  clock = jest.spyOn(Date, 'now').mockReturnValue(START);
});
afterEach(() => {
  jest.restoreAllMocks();
});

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

type Slot = { values: Map<string, unknown>; alarmAt: number | null; invite: Invite };

// 名前ごとに 1 つの Invite を作る。置いた値は、本物と同じく写しで受け渡す。
function fakeInvites() {
  const slots = new Map<string, Slot>();
  const slotOf = (name: string): Slot => {
    const existing = slots.get(name);
    if (existing) return existing;
    const values = new Map<string, unknown>();
    const slot = { values, alarmAt: null } as unknown as Slot;
    const storage = {
      kv: {
        get: (key: string) => structuredClone(values.get(key)),
        put: (key: string, value: unknown) => void values.set(key, structuredClone(value)),
      },
      setAlarm: async (at: number) => void (slot.alarmAt = at),
      deleteAll: async () => values.clear(),
    };
    slot.invite = new Invite({ storage } as unknown as ConstructorParameters<typeof Invite>[0]);
    slots.set(name, slot);
    return slot;
  };
  const env: Env['INVITES'] = {
    getByName: (name) => {
      const { invite } = slotOf(name);
      return {
        create: async (...args) => invite.create(...args),
        isOpen: async () => invite.isOpen(),
        read: async (...args) => structuredClone(invite.read(...args)),
        write: async (...args) => invite.write(...args),
      };
    },
  };
  return { env, slots };
}

function fake() {
  const invites = fakeInvites();
  const unused = async () => {
    throw new Error('招待は KV を使わない');
  };
  const env: Env = {
    INVITES: invites.env,
    REQUESTS: { get: unused, put: unused },
    ISSUE_LIMITER: fakeLimiter(10),
    ANSWER_LIMITER: fakeLimiter(20),
  };
  return { env, slots: invites.slots };
}

function call(env: Env, path: string, init?: RequestInit): Promise<Response> {
  return worker.fetch(new Request(`https://brewia.example${path}`, init), env);
}

let lastIp = 0;
// 回数の上限を確かめるテストのほかは、毎回ちがう IP から呼ぶ。
function anyIp(): string {
  lastIp += 1;
  return `2001:db8::${lastIp.toString(16)}`;
}

function post(env: Env, path: string, body: unknown, ip = anyIp()): Promise<Response> {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  const headers = { 'CF-Connecting-IP': ip, 'Content-Length': String(new TextEncoder().encode(text).length) };
  return call(env, path, { method: 'POST', headers, body: text });
}

type Issued = { id: string; url: string; key: string; expiresAt: number };

function create(env: Env, ip = anyIp()): Promise<Response> {
  return call(env, '/api/invites', { method: 'POST', headers: { 'CF-Connecting-IP': ip } });
}

async function issue(env: Env): Promise<Issued & { token: string }> {
  const issued: Issued = await (await create(env)).json();
  return { ...issued, token: issued.url.split('#')[1] };
}

function read(env: Env, id: string, key?: string): Promise<Response> {
  return call(env, `/api/invites/${id}`, { headers: key === undefined ? {} : { Authorization: `Bearer ${key}` } });
}

async function answersOf(env: Env, { id, key }: Issued) {
  return (await (await read(env, id, key)).json()).answers;
}

const check = (env: Env, body: unknown, ip?: string) => post(env, '/api/invites/check', body, ip);
const send = (env: Env, body: unknown, ip?: string) => post(env, '/api/invites/answer', body, ip);

// 回答の番号を、文字 1 つから 43 文字で作る。
const secret = (letter: string) => letter.repeat(43);

function answer(token: string, overrides: Record<string, unknown> = {}) {
  return { token, answer: secret('a'), name: 'はるか', taste: { strength: 1, bias: -1 }, notes: '華やか', ...overrides };
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Buffer.from(digest).toString('hex');
}

function expectCommonHeaders(response: Response) {
  expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
  expect(response.headers.get('Cache-Control')).toBe('no-store');
}

describe('招待を作る', () => {
  it('URL のフラグメントに token を置き、id・鍵・7 日後の期限を返す', async () => {
    const response = await create(fake().env);
    expect(response.status).toBe(201);
    expectCommonHeaders(response);
    const body: Issued = await response.json();
    expect(Object.keys(body).sort()).toEqual(['expiresAt', 'id', 'key', 'url']);
    const [base, token] = body.url.split('#');
    expect(base).toBe('https://brewia.example/i');
    expect(token).toMatch(SECRET);
    expect(body.key).toMatch(SECRET);
    expect(body.key).not.toBe(token);
    expect(body.id).toBe(await sha256Hex(token));
    expect(body.expiresAt).toBe(START + SEVEN_DAYS_MS);
  });

  it('招待ごとに別の token・鍵・置き場所を作り、token と鍵そのものは保存しない', async () => {
    const { env, slots } = fake();
    const first = await issue(env);
    const second = await issue(env);
    expect(new Set([first.token, first.key, second.token, second.key]).size).toBe(4);
    expect([...slots.keys()]).toEqual([first.id, second.id]);
    const saved = slots.get(first.id)!.values.get('invite');
    expect(saved).toEqual({ keyHash: await sha256Hex(first.key), expiresAt: first.expiresAt, answers: [] });
  });

  it('同じ IP からの 11 回目は 429、IP が分からなければ 400', async () => {
    const { env } = fake();
    for (let i = 0; i < 10; i++) expect((await create(env, '192.0.2.1')).status).toBe(201);
    expect((await create(env, '192.0.2.1')).status).toBe(429);
    expect((await create(env, '192.0.2.2')).status).toBe(201);
    expect((await call(env, '/api/invites', { method: 'POST' })).status).toBe(400);
  });
});

describe('回答を書く', () => {
  it('送った名前・味わい・メモを、アプリが鍵で読める。番号はハッシュだけが渡る', async () => {
    const { env } = fake();
    const invite = await issue(env);
    expect(await answersOf(env, invite)).toEqual([]);
    clock.mockReturnValue(START + 1000);
    const response = await send(env, answer(invite.token, { name: '　はるか ' }));
    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
    expectCommonHeaders(response);
    const received = await read(env, invite.id, invite.key);
    expect(received.status).toBe(200);
    expectCommonHeaders(received);
    expect(await received.json()).toEqual({
      expiresAt: invite.expiresAt,
      answers: [
        { id: await sha256Hex(secret('a')), name: 'はるか', taste: { strength: 1, bias: -1 }, notes: '華やか', answeredAt: START + 1000 },
      ],
    });
  });

  it('同じ番号は上書きで、書かれた順に並び、期限は延びない', async () => {
    const { env, slots } = fake();
    const invite = await issue(env);
    await send(env, answer(invite.token));
    clock.mockReturnValue(START + 1000);
    await send(env, answer(invite.token, { answer: secret('b'), name: 'ゆうた' }));
    clock.mockReturnValue(START + 2000);
    await send(env, answer(invite.token, { name: 'ハルカ', taste: { strength: 0, bias: 0 }, notes: '' }));
    expect(await answersOf(env, invite)).toEqual([
      { id: await sha256Hex(secret('b')), name: 'ゆうた', taste: { strength: 1, bias: -1 }, notes: '華やか', answeredAt: START + 1000 },
      { id: await sha256Hex(secret('a')), name: 'ハルカ', taste: { strength: 0, bias: 0 }, notes: '', answeredAt: START + 2000 },
    ]);
    expect(slots.get(invite.id)!.alarmAt).toBe(invite.expiresAt);
  });

  it('同時に書いても、全員の回答が残る', async () => {
    const { env } = fake();
    const invite = await issue(env);
    const letters = [...'abcdefghijklmnopqrst'];
    const statuses = await Promise.all(
      letters.map(async (letter) => (await send(env, answer(invite.token, { answer: secret(letter), name: letter }))).status),
    );
    expect(statuses).toEqual(letters.map(() => 204));
    const names = (await answersOf(env, invite)).map(({ name }: { name: string }) => name);
    expect(names.sort()).toEqual(letters);
  });

  it('同じ時刻に書かれても、時計が戻っても、answeredAt は書かれた順に進む', async () => {
    const { env } = fake();
    const invite = await issue(env);
    await send(env, answer(invite.token));
    await send(env, answer(invite.token, { answer: secret('b') }));
    clock.mockReturnValue(START - 1000);
    await send(env, answer(invite.token));
    const times = (await answersOf(env, invite)).map(({ answeredAt }: { answeredAt: number }) => answeredAt);
    expect(times).toEqual([START + 1, START + 2]);
  });

  it('21 人目は 409 で、書いた人の書き直しはできる', async () => {
    const { env } = fake();
    const invite = await issue(env);
    for (const letter of 'abcdefghijklmnopqrst') await send(env, answer(invite.token, { answer: secret(letter) }));
    const full = await send(env, answer(invite.token, { answer: secret('u') }));
    expect(full.status).toBe(409);
    expect((await send(env, answer(invite.token, { name: '直した' }))).status).toBe(204);
    const answers = await answersOf(env, invite);
    expect(answers).toHaveLength(20);
    expect(answers[19].name).toBe('直した');
  });

  it('ほかの招待には混ざらない', async () => {
    const { env } = fake();
    const first = await issue(env);
    const second = await issue(env);
    await send(env, answer(first.token));
    expect(await answersOf(env, second)).toEqual([]);
  });

  it('決まりから外れた本文は 400 で、書かない', async () => {
    const { env } = fake();
    const invite = await issue(env);
    const { token } = invite;
    const { notes, ...withoutNotes } = answer(token);
    const invalid: unknown[] = [
      answer(token, { taste: { strength: 2, bias: 0 } }),
      answer(token, { taste: { strength: 0, bias: 0.5 } }),
      answer(token, { taste: { strength: '1', bias: 0 } }),
      answer(token, { taste: { strength: 1 } }),
      answer(token, { taste: { strength: 1, bias: 0, extra: 0 } }),
      answer(token, { taste: null }),
      answer(token, { name: '' }),
      answer(token, { name: ' 　\n' }),
      answer(token, { name: 'あ'.repeat(21) }),
      answer(token, { name: 1 }),
      answer(token, { notes: null }),
      answer(token, { notes: '😀'.repeat(501) }),
      answer(token, { answer: 'a' }),
      answer(token, { answer: 1 }),
      answer(token, { answer: await sha256Hex(secret('a')) }),
      answer(token, { token: 1 }),
      answer(token, { bean: 'エチオピア' }),
      withoutNotes,
      [answer(token)],
      null,
      '',
      'token=x',
      '{"token":',
      JSON.stringify(answer(token)).replace('{', `{${' '.repeat(4096)}`),
    ];
    for (const body of invalid) {
      const response = await send(env, body);
      expect(response.status).toBe(400);
      expectCommonHeaders(response);
    }
    expect(notes).toBe('華やか');
    expect(await answersOf(env, invite)).toEqual([]);
  });

  it('名前は 20 文字、メモは 500 文字まで通り、絵文字も 1 文字と数える', async () => {
    const { env } = fake();
    const invite = await issue(env);
    expect((await send(env, answer(invite.token, { name: '😀'.repeat(20), notes: '😀'.repeat(500) }))).status).toBe(204);
    expect((await send(env, answer(invite.token, { name: ` ${'あ'.repeat(20)} `, notes: 'あ'.repeat(500) }))).status).toBe(204);
  });

  it('Content-Length が無い本文は読まずに 400', async () => {
    const { env } = fake();
    const { token } = await issue(env);
    const headers = { 'CF-Connecting-IP': anyIp() };
    const request = new Request('https://brewia.example/api/invites/answer', { method: 'POST', headers, body: JSON.stringify(answer(token)) });
    const reader = jest.spyOn(request.body!, 'getReader');
    expect((await worker.fetch(request, env)).status).toBe(400);
    expect(reader).not.toHaveBeenCalled();
  });

  it('同じ IP からの確認と回答は、合わせて 21 回目から 429', async () => {
    const { env } = fake();
    const { token } = await issue(env);
    for (let i = 0; i < 10; i++) {
      expect((await check(env, { token }, '192.0.2.1')).status).toBe(204);
      expect((await send(env, answer(token), '192.0.2.1')).status).toBe(204);
    }
    expect((await send(env, 'not json', '192.0.2.1')).status).toBe(429);
    expect((await check(env, { token }, '192.0.2.1')).status).toBe(429);
    expect((await check(env, { token }, '192.0.2.2')).status).toBe(204);
  });

  it('IP が分からなければ 400', async () => {
    const { env } = fake();
    const { token } = await issue(env);
    for (const [path, body] of [['check', { token }], ['answer', answer(token)]] as const) {
      expect((await call(env, `/api/invites/${path}`, { method: 'POST', body: JSON.stringify(body) })).status).toBe(400);
    }
  });
});

describe('開いたときの確認', () => {
  it('使える token は 204、存在しない・形の誤った token は 404。どちらも本文は空', async () => {
    const { env } = fake();
    const invite = await issue(env);
    await send(env, answer(invite.token));
    const open = await check(env, { token: invite.token });
    expect(open.status).toBe(204);
    expect(await open.text()).toBe('');
    expectCommonHeaders(open);
    for (const token of [secret('A'), invite.id, '', `${invite.token}=`]) {
      const missing = await check(env, { token });
      expect(missing.status).toBe(404);
      expect(await missing.text()).toBe('');
      expect((await send(env, answer(token))).status).toBe(404);
    }
  });

  it('本文が token の文字列だけでないと 400', async () => {
    const { env } = fake();
    const { token } = await issue(env);
    for (const body of [{}, { token: 1 }, { token, name: '' }, 'x', [token]]) {
      expect((await check(env, body)).status).toBe(400);
    }
  });

  it('当てずっぽうの token と id は、何も保存しない', async () => {
    const { env, slots } = fake();
    await check(env, { token: secret('A') });
    await send(env, answer(secret('A')));
    await read(env, '0'.repeat(64), secret('A'));
    expect([...slots.values()].every(({ values, alarmAt }) => values.size === 0 && alarmAt === null)).toBe(true);
  });
});

describe('アプリが読む', () => {
  it('鍵なし・誤った鍵・別の招待の鍵・token・存在しない id・形の誤った id は、同じ 404', async () => {
    const { env } = fake();
    const invite = await issue(env);
    const other = await issue(env);
    const refused = [
      ...[undefined, '', secret('x'), other.key, invite.token].map((key) => [invite.id, key] as const),
      ['0'.repeat(64), invite.key] as const,
      [invite.token, invite.key] as const,
    ];
    for (const [id, key] of refused) {
      const response = await read(env, id, key);
      expect(response.status).toBe(404);
      expect(await response.text()).toBe('');
      expectCommonHeaders(response);
    }
  });

  it('ページの道筋からは、ほかの人の回答を読めない', async () => {
    const { env } = fake();
    const { token } = await issue(env);
    await send(env, answer(token));
    for (const path of ['/api/invites', '/api/invites/check', '/api/invites/answer', `/api/invites/${token}`]) {
      expect((await call(env, path, { headers: { 'CF-Connecting-IP': anyIp() } })).status).toBe(404);
    }
  });
});

describe('期限', () => {
  it('7 日を過ぎると、消える前でも、読む・確かめる・書くのすべてが 404', async () => {
    const { env } = fake();
    const invite = await issue(env);
    await send(env, answer(invite.token));
    clock.mockReturnValue(invite.expiresAt - 1);
    expect((await read(env, invite.id, invite.key)).status).toBe(200);
    expect((await check(env, { token: invite.token })).status).toBe(204);
    expect((await send(env, answer(invite.token))).status).toBe(204);
    clock.mockReturnValue(invite.expiresAt);
    expect((await read(env, invite.id, invite.key)).status).toBe(404);
    expect((await check(env, { token: invite.token })).status).toBe(404);
    expect((await send(env, answer(invite.token))).status).toBe(404);
  });

  it('期限のアラームで、中身がすべて消える', async () => {
    const { env, slots } = fake();
    const invite = await issue(env);
    await send(env, answer(invite.token));
    const slot = slots.get(invite.id)!;
    expect(slot.alarmAt).toBe(invite.expiresAt);
    expect(slot.values.size).toBe(1);
    await slot.invite.alarm();
    expect(slot.values.size).toBe(0);
    expect((await read(env, invite.id, invite.key)).status).toBe(404);
  });
});

describe('入力ページ /i', () => {
  const page = readFileSync(join(__dirname, 'i.html'), 'utf8');

  it('ページの中のスクリプトと見た目だけを、応答ごとに変わる nonce で許す', async () => {
    const { env } = fake();
    const nonces = await Promise.all([1, 2].map(async () => {
      const response = await call(env, '/i');
      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
      expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
      expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expectCommonHeaders(response);
      const policy = response.headers.get('Content-Security-Policy')!;
      const nonce = policy.match(/script-src 'nonce-([^']+)'/)![1];
      expect(nonce).toMatch(SECRET);
      expect(policy).toBe(
        `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      );
      expect(await response.text()).toBe(page.replaceAll('{{nonce}}', nonce));
      return nonce;
    }));
    expect(nonces[0]).not.toBe(nonces[1]);
    expect(page.match(/<(script|style)\b[^>]*>/g)).toEqual(['<style nonce="{{nonce}}">', '<script nonce="{{nonce}}">']);
  });

  it('受け取った文字を HTML やスクリプトとして解釈しない', () => {
    expect(page).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|setHTML|document\.write|createContextualFragment|DOMParser|srcdoc|\beval\b|new Function/);
    expect(page).not.toMatch(/\son[a-z]+=|\sstyle=|javascript:/i);
    expect(page).toContain("$('title').textContent = bean || whose;");
    expect(page).toContain("$('whose').textContent = whose;");
    expect(page).toContain('tag.firstChild.textContent = trimmed;');
  });

  it('外部の資源を読まない', () => {
    expect(page).not.toMatch(/(src|href)=["']?(https?:)?\/\//i);
    expect(page).not.toMatch(/<(link|img|iframe)\b/i);
    expect(page).not.toMatch(/@import|url\(/i);
  });

  it('token と添え書きは「#」のあとから読み、token だけを本文で送る', () => {
    expect(page).toContain("const [token, note = ''] = location.hash.slice(1).split('.');");
    expect(page.match(/\bnote\b/g)).toHaveLength(2);
    expect(page).not.toMatch(/location\.(search|pathname|href)|[?&]token=/);
    expect(page.match(/fetch\(/g)).toHaveLength(1);
    expect(page.match(/'\/api\/[^']+'/g)).toEqual(["'/api/invites/answer'", "'/api/invites/check'"]);
  });

  it('共有したときに出る画像が、公開ページにある', () => {
    expect(page).toContain('<meta property="og:image" content="https://brewia.yjn279.workers.dev/og.png">');
    expect(readFileSync(join(__dirname, '..', 'site', 'og.png')).subarray(1, 4).toString()).toBe('PNG');
  });

  it('明暗の色が、アプリの色と一致する', () => {
    const names = {
      bg: 'background', fill: 'surface', ink: 'text', muted: 'textMuted', primary: 'primary', 'on-primary': 'onPrimary',
      off: 'disabledSurface', 'on-off': 'disabledText', dot: 'tickMajor', faint: 'faint', danger: 'danger', goal: 'tasteGoal',
    } as const;
    const blocks = { light: /^:root\{color-scheme:light dark;([^}]+)\}$/m, dark: /^@media\(prefers-color-scheme:dark\)\{:root\{([^}]+)\}\}$/m };
    for (const scheme of ['light', 'dark'] as const) {
      const { colors, tasteColors } = themes[scheme];
      const actual = Object.fromEntries([...page.match(blocks[scheme])![1].matchAll(/--([a-z0-9-]+):(#[0-9A-F]{6})/g)].map(([, name, color]) => [name, color]));
      const expected = Object.fromEntries([
        ...Object.entries(names).map(([name, key]) => [name, colors[key]]),
        ...tasteColors.flatMap((row, r) => row.map((color, c) => [`t${r}${c}`, color])),
      ]);
      expect(actual).toEqual(expected);
      expect(page).toContain(`<meta name="theme-color" content="${colors.background}" media="(prefers-color-scheme: ${scheme})">`);
    }
  });

  it('味わいの粒の並び・大きさ・ばねが、アプリの図と一致する', () => {
    const { tasteMap, motion } = themes.light;
    const constant = (name: string) => JSON.parse(page.match(new RegExp(`^  const ${name} = (.+);$`, 'm'))![1]);
    expect(constant('BEADS')).toEqual(tasteMap.beads);
    expect(constant('SPRING')).toEqual(motion.tasteSpring);
    expect(constant('POP')).toEqual(motion.tastePop);
    expect(constant('TOUCH')).toBe(tasteMap.touch);
    expect(constant('TAG_WIDTH')).toBe(tasteMap.tag.chosenWidth);
  });
});
