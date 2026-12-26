// 味わいの受け渡し口と、ログインと同期の受け口。/api/*・/i・/t だけをこの Worker が先に受け、ほかの公開ページは静的なアセットとして配られる。
// 入力ページの HTML は Worker に文字列として取り込む。
import { type Account, type Linked, isCount } from './account';
import invitePage from './i.html';
import { type AppleKey, type Identity, type Provider, identify, parseGrant, revokeApple } from './identity';
import { type Invite, type Taste, constantTimeEqual } from './invite';
import { type Body, base64url, json, parseJson, parseObject, readText } from './payload';
import inputPage from './t.html';

export { Account } from './account';
export { Invite } from './invite';

type KVNamespace = {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options: { expirationTtl: number }): Promise<void>;
};

type RateLimiter = {
  limit(options: { key: string }): Promise<{ success: boolean }>;
};

// Durable Object の公開メソッドは、呼び出し側からはすべて Promise を返す。
type Stub<Target, Method extends keyof Target> = {
  [Name in Method]: Target[Name] extends (...args: infer Args) => infer Result ? (...args: Args) => Promise<Awaited<Result>> : never;
};

export type Env = AppleKey & {
  INVITES: { getByName(name: string): Stub<Invite, 'create' | 'isOpen' | 'read' | 'write' | 'cancel'> };
  ACCOUNTS: { getByName(name: string): Stub<Account, 'signIn' | 'signOut' | 'find' | 'relink' | 'erase' | 'sync' | 'destination' | 'point'> };
  REQUESTS: KVNamespace;
  ISSUE_LIMITER: RateLimiter;
  ANSWER_LIMITER: RateLimiter;
  SESSION_LIMITER: RateLimiter;
  SYNC_LIMITER: RateLimiter;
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
const MAX_SYNC_BYTES = 1024 * 1024;
const MAX_NOTES_LENGTH = 500;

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

function notFound(): Response {
  return new Response(null, { status: 404 });
}

// 推測できない 256 ビットの乱数を、URL にそのまま置ける base64url（43 文字）にする。
function randomSecret(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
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

// 本文が 4096 バイトまでの JSON のときだけ、その値を返す。
async function readJson(request: Request): Promise<unknown> {
  const text = await readText(request, MAX_BODY_BYTES);
  return text === null ? null : parseJson(text);
}

async function readBody(request: Request, keys: string[]): Promise<Body | null> {
  return parseObject(await readJson(request), keys);
}

function isAxis(value: unknown): value is number {
  return Number.isInteger(value) && (value === -1 || value === 0 || value === 1);
}

function parseTaste(value: unknown): Taste | null {
  const taste = parseObject(value, ['strength', 'bias']);
  return taste && isAxis(taste.strength) && isAxis(taste.bias) ? { strength: taste.strength, bias: taste.bias } : null;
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

// アプリが鍵を使って、招待の回答を読む（GET）か、招待を取り消す（DELETE）。
async function manageInvite(request: Request, env: Env, id: string): Promise<Response> {
  const authorization = request.headers.get('Authorization');
  if (!ID_PATTERN.test(id) || !authorization?.startsWith('Bearer ')) return notFound();
  const keyHash = await sha256Hex(authorization.slice('Bearer '.length));
  const stub = env.INVITES.getByName(id);
  if (request.method === 'DELETE') return await stub.cancel(keyHash) ? new Response(null, { status: 204 }) : notFound();
  const invite = await stub.read(keyHash);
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
  const body = await readBody(request, ['token', 'taste', 'notes']);
  if (!body || typeof body.token !== 'string' || typeof body.notes !== 'string') return badRequest();
  const taste = parseTaste(body.taste);
  if (!taste || [...body.notes].length > MAX_NOTES_LENGTH) return badRequest();
  if (!TOKEN_PATTERN.test(body.token)) return notFound();
  const written = await env.INVITES.getByName(await sha256Hex(body.token)).write(taste, body.notes);
  return written ? new Response(null, { status: 204 }) : notFound();
}

function unauthorized(): Response {
  return new Response(null, { status: 401 });
}

function badGateway(): Response {
  return new Response(null, { status: 502 });
}

function conflict(): Response {
  return new Response(null, { status: 409 });
}

// ログインの鍵は「<アカウント名>.<乱数>」。アカウント名で置き場を引く。形が違えば null。
async function parseKey(text: string, env: Env) {
  const key = text.match(/^([0-9a-f]{64})\.([A-Za-z0-9_-]{43})$/);
  return key ? { name: key[1], account: env.ACCOUNTS.getByName(key[1]), hash: await sha256Hex(key[2]) } : null;
}

async function readKey(request: Request, env: Env) {
  const authorization = request.headers.get('Authorization');
  return authorization?.startsWith('Bearer ') ? parseKey(authorization.slice('Bearer '.length), env) : null;
}

// 送られた鍵と、そのアカウントに紐付いている相手。鍵が無効なら null。
async function readLogin(request: Request, env: Env) {
  const key = await readKey(request, env);
  const linked = await key?.account.find(key.hash);
  return key && linked ? { ...key, linked } : null;
}

// 相手の名前ごとの道しるべ。鍵の形に合わない名前の置き場なので、鍵では引けない。
const signpostOf = (name: string, env: Env) => env.ACCOUNTS.getByName(`link:${name}`);

// 相手が紐付いているアカウントに鍵を足し、そのアカウント名を返す。道しるべがなければ、相手の名前がそのままアカウント名になる。
// 着いた先でその相手が外されていれば、新しいアカウントを作り、道しるべをそこへ向ける。
async function enter(env: Env, name: string, provider: Provider, keyHash: string, appleRefreshToken: string | null): Promise<string> {
  const signpost = signpostOf(name, env);
  for (let to = await signpost.destination(); ; to = await signpost.point(to, await sha256Hex(randomSecret()))) {
    if (await env.ACCOUNTS.getByName(to ?? name).signIn(keyHash, provider, name, appleRefreshToken)) return to ?? name;
  }
}

async function signIn(request: Request, env: Env): Promise<Response> {
  const limited = await limitByIp(request, env.SESSION_LIMITER);
  if (limited) return limited;
  const grant = parseGrant(await readJson(request));
  if (!grant) return badRequest();
  let identity: Identity | null;
  try {
    identity = await identify(grant, env);
  } catch {
    return badGateway();
  }
  if (!identity) return unauthorized();
  const secret = randomSecret();
  const account = await enter(env, await sha256Hex(identity.user), grant.provider, await sha256Hex(secret), identity.appleRefreshToken);
  return json({ key: `${account}.${secret}` }, 200);
}

async function signOut(request: Request, env: Env): Promise<Response> {
  const limited = await limitByIp(request, env.SESSION_LIMITER);
  if (limited) return limited;
  const key = await readKey(request, env);
  return await key?.account.signOut(key.hash) ? new Response(null, { status: 204 }) : unauthorized();
}

async function sync(request: Request, env: Env): Promise<Response> {
  const limited = await limitByIp(request, env.SYNC_LIMITER);
  if (limited) return limited;
  const key = await readKey(request, env);
  return key ? key.account.sync(key.hash, await readText(request, MAX_SYNC_BYTES)) : unauthorized();
}

// ログイン中のアカウントに、もう 1 つの鍵 key のアカウントの相手を紐付け、そのアカウントを消す。端末は先に、そこの記録を cursor まで受け取り、ログイン中のアカウントへ送り終えている。
// 消す、道しるべを向ける、紐付ける、の順に行う。途中で止まると、その相手はどこにも紐付いていないままになり、もう一度試せる。
async function link(request: Request, env: Env): Promise<Response> {
  const limited = await limitByIp(request, env.SESSION_LIMITER);
  if (limited) return limited;
  const mine = await readLogin(request, env);
  if (!mine) return unauthorized();
  const body = await readBody(request, ['key', 'cursor']);
  const other = typeof body?.key === 'string' ? await parseKey(body.key, env) : null;
  if (!body || !other || !isCount(body.cursor)) return badRequest();
  const linked = await other.account.find(other.hash);
  if (!linked) return conflict();
  const [[provider, name], ...more] = Object.entries(linked.links);
  if (more.length > 0 || provider in mine.linked.links) return conflict();
  if ((await other.account.erase(other.hash, linked, body.cursor)).status !== 204) return conflict();
  const signpost = signpostOf(name, env);
  await signpost.point(await signpost.destination(), mine.name);
  const next = { links: { ...mine.linked.links, [provider]: name }, appleRefreshToken: mine.linked.appleRefreshToken ?? linked.appleRefreshToken };
  return await mine.account.relink(mine.hash, mine.linked, next) ? new Response(null, { status: 204 }) : conflict();
}

// Apple へ取り消しを伝える。伝える値がないか、伝われば true。
async function revoke(appleRefreshToken: string | null, env: Env): Promise<boolean> {
  if (appleRefreshToken === null) return true;
  try {
    await revokeApple(appleRefreshToken, env);
    return true;
  } catch {
    return false;
  }
}

// target の相手（google か apple か、その相手の名前）を外す。最後の 1 つは外さない。
async function unlink(request: Request, env: Env, target: string): Promise<Response> {
  const limited = await limitByIp(request, env.SESSION_LIMITER);
  if (limited) return limited;
  const mine = await readLogin(request, env);
  if (!mine) return unauthorized();
  const all = Object.entries(mine.linked.links);
  const removed = all.find((entry) => entry.includes(target));
  if (!removed) return new Response(null, { status: 204 });
  if (all.length === 1) return conflict();
  const [provider, name] = removed;
  const { appleRefreshToken } = mine.linked;
  if (provider === 'apple' && !await revoke(appleRefreshToken, env)) return badGateway();
  const next: Linked = { links: Object.fromEntries(all.filter((entry) => entry !== removed)), appleRefreshToken: provider === 'apple' ? null : appleRefreshToken };
  if (!await mine.account.relink(mine.hash, mine.linked, next)) return badGateway();
  await signpostOf(name, env).point(mine.name, null);
  return new Response(null, { status: 204 });
}

// Apple が紐付いていれば、先に Apple へ取り消しを伝える。伝わらなければ、何も消さない。
async function deleteAccount(request: Request, env: Env): Promise<Response> {
  const limited = await limitByIp(request, env.SESSION_LIMITER);
  if (limited) return limited;
  const mine = await readLogin(request, env);
  if (!mine) return unauthorized();
  if (!await revoke(mine.linked.appleRefreshToken, env)) return badGateway();
  const erased = await mine.account.erase(mine.hash, mine.linked);
  if (erased.status === 204) await Promise.all(Object.values(mine.linked.links).map((name) => signpostOf(name, env).point(mine.name, null)));
  return erased;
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
  if (pathname === '/api/invitations' && request.method === 'POST') return createInvite(request, env);
  if (pathname === '/api/invitations/check' && request.method === 'POST') return checkInvite(request, env);
  if (pathname === '/api/invitations/answer' && request.method === 'POST') return answerInvite(request, env);
  const managing = pathname.match(/^\/api\/invitations\/([^/]+)$/);
  if (managing && ['GET', 'DELETE'].includes(request.method)) return manageInvite(request, env, managing[1]);
  if (pathname === '/api/session' && request.method === 'POST') return signIn(request, env);
  if (pathname === '/api/session' && request.method === 'DELETE') return signOut(request, env);
  if (pathname === '/api/sync' && request.method === 'POST') return sync(request, env);
  if (pathname === '/api/links' && request.method === 'POST') return link(request, env);
  const unlinking = pathname.match(/^\/api\/links\/([^/]+)$/);
  if (unlinking && request.method === 'DELETE') return unlink(request, env, unlinking[1]);
  if (pathname === '/api/account' && request.method === 'DELETE') return deleteAccount(request, env);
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
