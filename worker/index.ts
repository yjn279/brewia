// 味わいの受け渡し口。/api/*・/i・/t だけをこの Worker が先に受け、ほかの公開ページは静的なアセットとして配られる。
// 入力ページの HTML は Worker に文字列として取り込む。
import invitePage from './i.html';
import { type Invite, type Taste, constantTimeEqual } from './invite';
import inputPage from './t.html';

export { Invite } from './invite';

type KVNamespace = {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options: { expirationTtl: number }): Promise<void>;
};

type RateLimiter = {
  limit(options: { key: string }): Promise<{ success: boolean }>;
};

// Durable Object の公開メソッドは、呼び出し側からはすべて Promise を返す。
type InviteStub = {
  [Method in 'create' | 'isOpen' | 'read' | 'write']: (
    ...args: Parameters<Invite[Method]>
  ) => Promise<Awaited<ReturnType<Invite[Method]>>>;
};

export type Env = {
  INVITES: { getByName(name: string): InviteStub };
  REQUESTS: KVNamespace;
  ISSUE_LIMITER: RateLimiter;
  ANSWER_LIMITER: RateLimiter;
};

// Worker のすべての応答に付ける。検索に載せず、途中で保存させない。
function withCommonHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('X-Robots-Tag', 'noindex');
  headers.set('Cache-Control', 'no-store');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

const TTL_SECONDS = 7 * 24 * 60 * 60;
// KV の expirationTtl の下限。残りがこれより短いものは期限切れとして扱う。
const MIN_TTL_SECONDS = 60;
const ID_PATTERN = /^[0-9a-f]{64}$/;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const MAX_BODY_BYTES = 4096;
const MAX_NOTES_LENGTH = 500;
const MAX_NAME_LENGTH = 20;

type Answer = {
  taste: Taste;
  notes: string;
  answeredAt: number;
};

// KV に置く値。トークンと鍵そのものは持たず、鍵はハッシュだけを持つ。
type Stored = {
  keyHash: string;
  expiresAt: number;
  answer: Answer | null;
};

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function notFound(): Response {
  return new Response(null, { status: 404 });
}

// 推測できない 256 ビットの乱数を、URL にそのまま置ける base64url（43 文字）にする。
function randomSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// 回数の上限を IP ごとに確かめる。通れば null、止めるなら応答を返す。
async function limitByIp(request: Request, limiter: RateLimiter): Promise<Response | null> {
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return new Response(null, { status: 400 });
  const { success } = await limiter.limit({ key: ip });
  return success ? null : new Response(null, { status: 429 });
}

async function issue(request: Request, env: Env): Promise<Response> {
  const limited = await limitByIp(request, env.ISSUE_LIMITER);
  if (limited) return limited;
  const token = randomSecret();
  const key = randomSecret();
  const id = await sha256Hex(token);
  const expiresAt = Date.now() + TTL_SECONDS * 1000;
  const stored: Stored = { keyHash: await sha256Hex(key), expiresAt, answer: null };
  await env.REQUESTS.put(id, JSON.stringify(stored), { expirationTtl: TTL_SECONDS });
  const url = `${new URL(request.url).origin}/t#${token}`;
  return json({ id, url, key, expiresAt }, 201);
}

async function receive(request: Request, env: Env, id: string): Promise<Response> {
  const authorization = request.headers.get('Authorization');
  if (!ID_PATTERN.test(id) || !authorization?.startsWith('Bearer ')) return notFound();
  const value = await env.REQUESTS.get(id);
  if (value === null) return notFound();
  const stored: Stored = JSON.parse(value);
  const keyHash = await sha256Hex(authorization.slice('Bearer '.length));
  if (!constantTimeEqual(keyHash, stored.keyHash) || Date.now() >= stored.expiresAt) return notFound();
  return json({ expiresAt: stored.expiresAt, answer: stored.answer }, 200);
}

function badRequest(): Response {
  return new Response(null, { status: 400 });
}

type Body = Record<string, unknown>;

// 本文を 4096 バイトまで読む。Content-Length が無い・上限を超えるときは読まずに、
// 実際の本文が上限を超えたらその時点で読むのをやめて、null を返す。
async function readLimitedText(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get('Content-Length') ?? NaN);
  if (!Number.isInteger(declared) || declared < 0 || declared > MAX_BODY_BYTES) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

// 本文が 4096 バイトまでの JSON のオブジェクトで、キーがちょうど keys のときだけ返す。
async function readBody(request: Request, keys: string[]): Promise<Body | null> {
  const text = await readLimitedText(request);
  if (text === null) return null;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const actual = Object.keys(body).sort();
  const expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((key, i) => key !== expected[i])) return null;
  return body as Body;
}

function isAxis(value: unknown): value is number {
  return Number.isInteger(value) && (value === -1 || value === 0 || value === 1);
}

function parseTaste(value: unknown): Taste | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const keys = Object.keys(value).sort();
  if (keys.length !== 2 || keys[0] !== 'bias' || keys[1] !== 'strength') return null;
  const { strength, bias } = value as Record<string, unknown>;
  return isAxis(strength) && isAxis(bias) ? { strength, bias } : null;
}

type Found = { id: string; stored: Stored; remainingSeconds: number };

// 入力用のトークンで、まだ書ける依頼を探す。形の誤り・存在しない・期限切れはどれも null。
async function findByToken(env: Env, token: string): Promise<Found | null> {
  if (!TOKEN_PATTERN.test(token)) return null;
  const id = await sha256Hex(token);
  const value = await env.REQUESTS.get(id);
  if (value === null) return null;
  const stored: Stored = JSON.parse(value);
  const remainingSeconds = Math.ceil((stored.expiresAt - Date.now()) / 1000);
  if (remainingSeconds < MIN_TTL_SECONDS) return null;
  return { id, stored, remainingSeconds };
}

async function check(request: Request, env: Env): Promise<Response> {
  const limited = await limitByIp(request, env.ANSWER_LIMITER);
  if (limited) return limited;
  const body = await readBody(request, ['token']);
  if (!body || typeof body.token !== 'string') return badRequest();
  const found = await findByToken(env, body.token);
  return found ? new Response(null, { status: 204 }) : notFound();
}

async function answer(request: Request, env: Env): Promise<Response> {
  const limited = await limitByIp(request, env.ANSWER_LIMITER);
  if (limited) return limited;
  const body = await readBody(request, ['token', 'taste', 'notes']);
  if (!body || typeof body.token !== 'string' || typeof body.notes !== 'string') return badRequest();
  const taste = parseTaste(body.taste);
  if (!taste || [...body.notes].length > MAX_NOTES_LENGTH) return badRequest();
  const found = await findByToken(env, body.token);
  if (!found) return notFound();
  // 送り直しは上書き。期限は発行のときのまま延ばさない。
  const stored: Stored = {
    ...found.stored,
    answer: { taste, notes: body.notes, answeredAt: Date.now() },
  };
  await env.REQUESTS.put(found.id, JSON.stringify(stored), { expirationTtl: found.remainingSeconds });
  return new Response(null, { status: 204 });
}

// 招待の入力ページ。応答ごとの nonce を付けた、ページの中のスクリプトと見た目だけを動かし、通信はこの Worker にだけ許す。
function showInvitePage(): Response {
  const nonce = randomSecret();
  const policy = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src 'nonce-${nonce}'`,
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ];
  return new Response(invitePage.replaceAll('{{nonce}}', nonce), {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': policy.join('; '),
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function createInvite(request: Request, env: Env): Promise<Response> {
  const limited = await limitByIp(request, env.ISSUE_LIMITER);
  if (limited) return limited;
  const token = randomSecret();
  const key = randomSecret();
  const id = await sha256Hex(token);
  const expiresAt = Date.now() + TTL_SECONDS * 1000;
  await env.INVITES.getByName(id).create(await sha256Hex(key), expiresAt);
  return json({ id, url: `${new URL(request.url).origin}/i#${token}`, key, expiresAt }, 201);
}

async function readInvite(request: Request, env: Env, id: string): Promise<Response> {
  const authorization = request.headers.get('Authorization');
  if (!ID_PATTERN.test(id) || !authorization?.startsWith('Bearer ')) return notFound();
  const keyHash = await sha256Hex(authorization.slice('Bearer '.length));
  const invite = await env.INVITES.getByName(id).read(keyHash);
  return invite ? json(invite, 200) : notFound();
}

async function checkInvite(request: Request, env: Env): Promise<Response> {
  const limited = await limitByIp(request, env.ANSWER_LIMITER);
  if (limited) return limited;
  const body = await readBody(request, ['token']);
  if (!body || typeof body.token !== 'string') return badRequest();
  if (!TOKEN_PATTERN.test(body.token)) return notFound();
  const open = await env.INVITES.getByName(await sha256Hex(body.token)).isOpen();
  return open ? new Response(null, { status: 204 }) : notFound();
}

async function answerInvite(request: Request, env: Env): Promise<Response> {
  const limited = await limitByIp(request, env.ANSWER_LIMITER);
  if (limited) return limited;
  const body = await readBody(request, ['token', 'answer', 'name', 'taste', 'notes']);
  if (!body) return badRequest();
  const { token, answer, name, notes } = body;
  if (typeof token !== 'string' || typeof answer !== 'string' || typeof name !== 'string' || typeof notes !== 'string') {
    return badRequest();
  }
  const taste = parseTaste(body.taste);
  const trimmed = name.trim();
  const nameLength = [...trimmed].length;
  if (!taste || !TOKEN_PATTERN.test(answer) || nameLength === 0 || nameLength > MAX_NAME_LENGTH || [...notes].length > MAX_NOTES_LENGTH) {
    return badRequest();
  }
  if (!TOKEN_PATTERN.test(token)) return notFound();
  const invite = env.INVITES.getByName(await sha256Hex(token));
  const result = await invite.write({ id: await sha256Hex(answer), name: trimmed, taste, notes });
  if (result === 'gone') return notFound();
  return new Response(null, { status: result === 'full' ? 409 : 204 });
}

async function route(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === '/i' && request.method === 'GET') return showInvitePage();
  if (pathname === '/t' && request.method === 'GET') {
    return new Response(inputPage, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer' },
    });
  }
  if (pathname === '/api/invites' && request.method === 'POST') return createInvite(request, env);
  if (pathname === '/api/invites/check' && request.method === 'POST') return checkInvite(request, env);
  if (pathname === '/api/invites/answer' && request.method === 'POST') return answerInvite(request, env);
  const reading = pathname.match(/^\/api\/invites\/([^/]+)$/);
  if (reading && request.method === 'GET') return readInvite(request, env, reading[1]);
  if (pathname === '/api/requests' && request.method === 'POST') return issue(request, env);
  const receiving = pathname.match(/^\/api\/requests\/([^/]+)$/);
  if (receiving && request.method === 'GET') return receive(request, env, receiving[1]);
  if (pathname === '/api/answers/check' && request.method === 'POST') return check(request, env);
  if (pathname === '/api/answers' && request.method === 'POST') return answer(request, env);
  return notFound();
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    return withCommonHeaders(await route(request, env));
  },
};

export default worker;
