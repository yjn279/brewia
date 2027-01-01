import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COUNTRIES, ROASTS } from '../src/domain/choices';
import { themes } from '../src/theme/tokens';
import worker, { type Env, Invite } from './index';
import { fakeCtx, fakeEnv, fakeLimiter } from './testing';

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

type Slot = { values: Map<string, unknown>; alarmAt: number | null; invite: Invite };

// 名前ごとに 1 つの Invite を作る。置いた値は、本物と同じく写しで受け渡す。
function fakeInvites() {
  const slots = new Map<string, Slot>();
  // true にすると、アラームを置けない。
  const faults = { setAlarm: false };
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
      setAlarm: async (at: number) => {
        if (faults.setAlarm) throw new Error('アラームを置けない');
        slot.alarmAt = at;
      },
      deleteAlarm: async () => void (slot.alarmAt = null),
      deleteAll: async () => values.clear(),
      // 本物と同じく、中の処理が失敗したら、値とアラームを始める前に戻して、同じ例外を投げる。
      transaction: async <T>(closure: () => Promise<T>): Promise<T> => {
        const before = { values: structuredClone(values), alarmAt: slot.alarmAt };
        try {
          return await closure();
        } catch (error) {
          values.clear();
          for (const [key, value] of before.values) values.set(key, value);
          slot.alarmAt = before.alarmAt;
          throw error;
        }
      },
    };
    slot.invite = new Invite({ storage } as unknown as ConstructorParameters<typeof Invite>[0], undefined);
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
        cancel: async (...args) => invite.cancel(...args),
      };
    },
  };
  return { env, slots, faults };
}

function fake() {
  const invites = fakeInvites();
  const env = fakeEnv({ INVITES: invites.env, ISSUE_LIMITER: fakeLimiter(10), ANSWER_LIMITER: fakeLimiter(20) });
  return { env, slots: invites.slots, faults: invites.faults };
}

function call(env: Env, path: string, init?: RequestInit): Promise<Response> {
  return worker.fetch(new Request(`https://brewia.example${path}`, init), env, fakeCtx);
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
  return call(env, '/api/invitations', { method: 'POST', headers: { 'CF-Connecting-IP': ip } });
}

async function issue(env: Env): Promise<Issued & { token: string }> {
  const issued: Issued = await (await create(env)).json();
  return { ...issued, token: issued.url.split('#')[1] };
}

function manage(method: 'GET' | 'DELETE') {
  return (env: Env, id: string, key?: string): Promise<Response> =>
    call(env, `/api/invitations/${id}`, { method, headers: key === undefined ? {} : { Authorization: `Bearer ${key}` } });
}
const read = manage('GET');
const cancel = manage('DELETE');

async function answerOf(env: Env, { id, key }: Issued) {
  return (await (await read(env, id, key)).json()).answer;
}

const check = (env: Env, body: unknown, ip?: string) => post(env, '/api/invitations/check', body, ip);
const send = (env: Env, body: unknown, ip?: string) => post(env, '/api/invitations/answer', body, ip);

// token や鍵と同じ形の文字列を、文字 1 つから 43 文字で作る。
const secret = (letter: string) => letter.repeat(43);

function answer(token: string, overrides: Record<string, unknown> = {}) {
  return { token, taste: { strength: 1, bias: -1 }, notes: '華やか', ...overrides };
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
    const saved = [...slots.get(first.id)!.values.values()];
    expect(saved).toEqual([{ keyHash: await sha256Hex(first.key), expiresAt: first.expiresAt, answer: null }]);
  });

  it('同じ IP からの 11 回目は 429、IP が分からなければ 400', async () => {
    const { env } = fake();
    for (let i = 0; i < 10; i++) expect((await create(env, '192.0.2.1')).status).toBe(201);
    expect((await create(env, '192.0.2.1')).status).toBe(429);
    expect((await create(env, '192.0.2.2')).status).toBe(201);
    expect((await call(env, '/api/invitations', { method: 'POST' })).status).toBe(400);
  });

  it('期限のアラームを置けなければ 500 になり、中身もアラームも残らない', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const { env, slots, faults } = fake();
    faults.setAlarm = true;
    const response = await create(env);
    expect(response.status).toBe(500);
    expectCommonHeaders(response);
    expect([...slots.values()].map(({ values, alarmAt }) => ({ saved: values.size, alarmAt }))).toEqual([{ saved: 0, alarmAt: null }]);
  });
});

describe('回答を書く', () => {
  it('送った味わいとメモを、アプリが鍵で読める', async () => {
    const { env } = fake();
    const invite = await issue(env);
    expect(await answerOf(env, invite)).toBeNull();
    clock.mockReturnValue(START + 1000);
    const response = await send(env, answer(invite.token));
    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
    expectCommonHeaders(response);
    const received = await read(env, invite.id, invite.key);
    expect(received.status).toBe(200);
    expectCommonHeaders(received);
    expect(await received.json()).toEqual({ answer: { taste: { strength: 1, bias: -1 }, notes: '華やか', answeredAt: START + 1000 } });
  });

  it('置くのは、鍵のハッシュ・期限・味わい・メモ・時刻だけ', async () => {
    const { env, slots } = fake();
    const invite = await issue(env);
    await send(env, answer(invite.token));
    expect([...slots.get(invite.id)!.values.values()]).toEqual([
      { keyHash: await sha256Hex(invite.key), expiresAt: invite.expiresAt, answer: { taste: { strength: 1, bias: -1 }, notes: '華やか', answeredAt: START } },
    ]);
  });

  it('書き直しは上書きで、期限は延びない', async () => {
    const { env, slots } = fake();
    const invite = await issue(env);
    await send(env, answer(invite.token));
    clock.mockReturnValue(START + 2000);
    await send(env, answer(invite.token, { taste: { strength: 0, bias: 0 }, notes: '' }));
    expect(await answerOf(env, invite)).toEqual({ taste: { strength: 0, bias: 0 }, notes: '', answeredAt: START + 2000 });
    expect(slots.get(invite.id)!.alarmAt).toBe(invite.expiresAt);
  });

  it('同じ時刻に書き直しても、時計が戻っても、answeredAt は必ず進む', async () => {
    const { env } = fake();
    const invite = await issue(env);
    const times: number[] = [];
    for (const now of [START, START, START - 1000]) {
      clock.mockReturnValue(now);
      await send(env, answer(invite.token));
      times.push((await answerOf(env, invite)).answeredAt);
    }
    expect(times).toEqual([START, START + 1, START + 2]);
  });

  it('ほかの招待には混ざらない', async () => {
    const { env } = fake();
    const [first, second] = [await issue(env), await issue(env)];
    await send(env, answer(first.token, { notes: '1 人目' }));
    expect(await answerOf(env, second)).toBeNull();
    await send(env, answer(second.token, { notes: '2 人目' }));
    await send(env, answer(second.token, { notes: '2 人目の書き直し' }));
    expect([(await answerOf(env, first)).notes, (await answerOf(env, second)).notes]).toEqual(['1 人目', '2 人目の書き直し']);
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
      answer(token, { notes: null }),
      answer(token, { notes: '😀'.repeat(501) }),
      answer(token, { token: 1 }),
      answer(token, { name: 'はるか' }),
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
    expect(await answerOf(env, invite)).toBeNull();
  });

  it('メモは 500 文字まで通り、絵文字も 1 文字と数える', async () => {
    const { env } = fake();
    const invite = await issue(env);
    expect((await send(env, answer(invite.token, { notes: '😀'.repeat(500) }))).status).toBe(204);
    expect((await send(env, answer(invite.token, { notes: 'あ'.repeat(500) }))).status).toBe(204);
  });

  it('Content-Length が無い・上限を超える・数でない本文は読まずに 400', async () => {
    const { env } = fake();
    const { token } = await issue(env);
    for (const length of [undefined, '4097', 'abc']) {
      const headers: Record<string, string> = { 'CF-Connecting-IP': anyIp() };
      if (length !== undefined) headers['Content-Length'] = length;
      const request = new Request('https://brewia.example/api/invitations/answer', { method: 'POST', headers, body: JSON.stringify(answer(token)) });
      const reader = jest.spyOn(request.body!, 'getReader');
      expect((await worker.fetch(request, env, fakeCtx)).status).toBe(400);
      expect(reader).not.toHaveBeenCalled();
    }
  });

  it('Content-Length より長い本文は、上限を超えた時点で読むのをやめて 400', async () => {
    const { env } = fake();
    const invite = await issue(env);
    const chunk = new TextEncoder().encode(' '.repeat(1024));
    let pulls = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(chunk);
      },
    });
    const request = new Request('https://brewia.example/api/invitations/answer', {
      method: 'POST',
      headers: { 'CF-Connecting-IP': anyIp(), 'Content-Length': '10' },
      body,
      duplex: 'half',
    } as RequestInit);
    expect((await worker.fetch(request, env, fakeCtx)).status).toBe(400);
    // 1024 バイトずつ 5 回目で 4096 バイトを超え、そこで読むのをやめる。
    expect(pulls).toBeGreaterThanOrEqual(5);
    expect(pulls).toBeLessThanOrEqual(6);
    expect(await answerOf(env, invite)).toBeNull();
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
      expect((await call(env, `/api/invitations/${path}`, { method: 'POST', body: JSON.stringify(body) })).status).toBe(400);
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
    await cancel(env, '0'.repeat(64), secret('A'));
    expect([...slots.values()].every(({ values, alarmAt }) => values.size === 0 && alarmAt === null)).toBe(true);
  });
});

describe('アプリが鍵で読む・取り消す', () => {
  it.each([['読む', read], ['取り消す', cancel]])('%s: 鍵なし・誤った鍵・別の招待の鍵・token・存在しない id・形の誤った id は、同じ 404 で、中身は変わらない', async (_, act) => {
    const { env, slots } = fake();
    const invite = await issue(env);
    const other = await issue(env);
    await send(env, answer(invite.token));
    const refused = [
      ...[undefined, '', secret('x'), other.key, invite.token].map((key) => [invite.id, key] as const),
      ['0'.repeat(64), invite.key] as const,
      [invite.token, invite.key] as const,
    ];
    for (const [id, key] of refused) {
      const response = await act(env, id, key);
      expect(response.status).toBe(404);
      expect(await response.text()).toBe('');
      expectCommonHeaders(response);
    }
    expect((await answerOf(env, invite)).notes).toBe('華やか');
    expect(await answerOf(env, other)).toBeNull();
    expect([invite, other].map(({ id }) => slots.get(id)!.alarmAt)).toEqual([invite.expiresAt, other.expiresAt]);
  });

  it('取り消すと、中身と期限のアラームがすぐに消え、読む・確かめる・書く・もう一度取り消すのすべてが 404 になる。ほかの招待は変わらない', async () => {
    const { env, slots } = fake();
    const [invite, other] = [await issue(env), await issue(env)];
    for (const { token } of [invite, other]) await send(env, answer(token));
    const response = await cancel(env, invite.id, invite.key);
    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
    expectCommonHeaders(response);
    expect(slots.get(invite.id)).toMatchObject({ values: new Map(), alarmAt: null });
    for (const refused of [
      await read(env, invite.id, invite.key), await check(env, { token: invite.token }), await send(env, answer(invite.token)), await cancel(env, invite.id, invite.key),
    ]) expect(refused.status).toBe(404);
    expect(slots.get(invite.id)).toMatchObject({ values: new Map(), alarmAt: null });
    expect((await answerOf(env, other)).notes).toBe('華やか');
    expect(slots.get(other.id)!.alarmAt).toBe(other.expiresAt);
  });

  it('ページの道筋からは、書いた内容を読めない', async () => {
    const { env } = fake();
    const { token } = await issue(env);
    await send(env, answer(token));
    for (const path of ['/api/invitations', '/api/invitations/check', '/api/invitations/answer', `/api/invitations/${token}`]) {
      expect((await call(env, path, { headers: { 'CF-Connecting-IP': anyIp() } })).status).toBe(404);
    }
  });
});

describe('期限', () => {
  it('7 日を過ぎると、消える前でも、読む・確かめる・書く・取り消すのすべてが 404', async () => {
    const { env } = fake();
    const invite = await issue(env);
    await send(env, answer(invite.token));
    clock.mockReturnValue(invite.expiresAt - 1);
    expect((await read(env, invite.id, invite.key)).status).toBe(200);
    expect((await check(env, { token: invite.token })).status).toBe(204);
    expect((await send(env, answer(invite.token))).status).toBe(204);
    clock.mockReturnValue(invite.expiresAt);
    expect((await read(env, invite.id, invite.key)).status).toBe(404);
    expect((await cancel(env, invite.id, invite.key)).status).toBe(404);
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

describe('使えない招待の扱い', () => {
  it('中身の形が違う招待は、確かめる・書く・読む・取り消すのすべてが、存在しない招待と同じ 404 で、期限のアラームで消える', async () => {
    const { env, slots } = fake();
    const invite = await issue(env);
    const slot = slots.get(invite.id)!;
    slot.values.clear();
    slot.values.set('invite', { keyHash: await sha256Hex(invite.key), expiresAt: invite.expiresAt, answers: [] });
    for (const response of [await check(env, { token: invite.token }), await send(env, answer(invite.token)), await read(env, invite.id, invite.key), await cancel(env, invite.id, invite.key)]) {
      expect(response.status).toBe(404);
      expect(await response.text()).toBe('');
      expectCommonHeaders(response);
    }
    await slot.invite.alarm();
    expect(slot.values.size).toBe(0);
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
    expect(page).toContain("$('title').textContent = text('bean') || when;");
    expect(page).toContain("$('when').textContent = when;");
    expect(page).toContain('item.append(words);');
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
    expect(page.match(/'\/api\/[^']+'/g)).toEqual(["'/api/invitations/answer'", "'/api/invitations/check'"]);
    expect(page.replace(/\s+/g, ' ')).toContain("post('/api/invitations/answer', { token, taste: { strength: 1 - taste[0], bias: taste[1] - 1 }, notes: notes.value, })");
  });

  it('入力の欄はメモだけで、書く人の名前を読まない', () => {
    expect(page.match(/<(input|textarea|select)\b/g)).toEqual(['<textarea']);
    expect([...page.matchAll(/\btext\('(\w+)'\)|\bknown\(\w+, '(\w+)'\)|\bwritten\.(\w+)/g)].map(([, ...keys]) => keys.find(Boolean)).filter((key, i, all) => all.indexOf(key) === i).sort())
      .toEqual(['bean', 'by', 'from', 'on', 'roast', 'shop']);
  });

  it('生産国と焙煎度の言葉と色が、アプリの選択肢と一致する', () => {
    const table = (name: string) => JSON.parse(page.match(new RegExp(`^  const ${name} = (\\{[^;]+\\});$`, 'm'))![1]);
    expect(table('COUNTRIES')).toEqual(Object.fromEntries(COUNTRIES.map(({ id, label, flag }) => [id, `${flag} ${label}`])));
    expect(table('ROASTS')).toEqual(Object.fromEntries(ROASTS.map(({ id, label }) => [id, [themes.light.roastColors[id], `${label}ロースト`]])));
  });

  it('プライバシーポリシーは別のタブで開き、書きかけのページと、閉じられる状態を残す', () => {
    expect(page).toContain('<a class="cap policy" href="/privacy/" target="_blank" rel="noopener">');
    expect(page).toContain('window.close()');
  });

  it('共有したときに出る画像が、公開ページにある', () => {
    expect(page).toContain('<meta property="og:image" content="https://brewia.catenaria.dev/og.png">');
    expect(readFileSync(join(__dirname, '..', 'site', 'og.png')).subarray(1, 4).toString()).toBe('PNG');
  });

  it('明暗の色が、アプリの色と一致する', () => {
    const names = {
      bg: 'background', fill: 'surface', ink: 'text', muted: 'textMuted', primary: 'primary', 'on-primary': 'onPrimary',
      off: 'disabledSurface', 'on-off': 'disabledText', dot: 'tickMajor', faint: 'faint', danger: 'danger', accent: 'accent',
    } as const;
    const blocks = { light: /^:root\{color-scheme:light dark;([^}]+)\}$/m, dark: /^@media\(prefers-color-scheme:dark\)\{:root\{([^}]+)\}\}$/m };
    for (const scheme of ['light', 'dark'] as const) {
      const { colors } = themes[scheme];
      const actual = Object.fromEntries([...page.match(blocks[scheme])![1].matchAll(/--([a-z0-9-]+):(#[0-9A-F]{6})/g)].map(([, name, color]) => [name, color]));
      expect(actual).toEqual(Object.fromEntries(Object.entries(names).map(([name, key]) => [name, colors[key]])));
      expect(page).toContain(`<meta name="theme-color" content="${colors.background}" media="(prefers-color-scheme: ${scheme})">`);
    }
  });

  it('味わいの図の寸法とばねが、アプリの図と一致する', () => {
    const { tasteMap: { inset, aside, clear, apart, arrow, point, near, hold, reach }, motion } = themes.light;
    const constant = (name: string) => JSON.parse(page.match(new RegExp(`^  const ${name} = (.+);$`, 'm'))![1]);
    expect(constant('PLANE')).toEqual({ inset, aside, clear, apart, ...arrow, point, near, hold, reach });
    expect(constant('SPRING')).toEqual(motion.spring);
  });
});
