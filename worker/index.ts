// 味わいの受け渡し口と、ログインと同期の受け口。/api/*・/i・/t だけをこの Worker が先に受け、ほかの公開ページは静的なアセットとして配られる。
// 入力ページの HTML は Worker に文字列として取り込む。
import { type Account, type Partner, isCount, signpostOf } from './account';
import invitePage from './i.html';
import { type AppleKey, type Identity, identify, parseGrant, revokeApple } from './identity';
import { type Invite, type Taste, constantTimeEqual } from './invite';
import { report, reportException } from './log';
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
  ACCOUNTS: { getByName(name: string): Stub<Account, 'visit' | 'move' | 'clear' | 'enter' | 'signOut' | 'read' | 'link' | 'close' | 'join' | 'remove' | 'sync'> };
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
  const linked = await key?.account.read(key.hash);
  return key && linked ? { ...key, linked } : null;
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
  const partner = { provider: grant.provider, name: await sha256Hex(identity.user) };
  const secret = randomSecret();
  const account = await signpostOf(partner.name, env).visit(partner, await sha256Hex(secret), identity.appleRefreshToken, await sha256Hex(randomSecret()));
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

// ログイン中のアカウントに、もう 1 つの鍵 key のアカウントの相手を紐付け、そのアカウントを消す。
async function link(request: Request, env: Env): Promise<Response> {
  const limited = await limitByIp(request, env.SESSION_LIMITER);
  if (limited) return limited;
  const mine = await readLogin(request, env);
  if (!mine) return unauthorized();
  const body = await readBody(request, ['key', 'cursor']);
  const other = typeof body?.key === 'string' ? await parseKey(body.key, env) : null;
  if (!body || !other || !isCount(body.cursor)) return badRequest();
  const linked = await other.account.read(other.hash);
  if (!linked) return conflict();
  const [[provider, name]] = Object.entries(linked.links);
  return mine.account.link(mine.hash, { provider, name } as Partner, { name: other.name, keyHash: other.hash, cursor: body.cursor });
}

// ログイン中のアカウントから、names の相手を外す。Apple が入っていれば、先に Apple へ取り消しを伝える。伝わらなければ、何も変えない。
async function remove({ account, hash, linked }: NonNullable<Awaited<ReturnType<typeof readLogin>>>, names: string[], env: Env): Promise<Response> {
  if (linked.links.apple && names.includes(linked.links.apple)) {
    try {
      await revokeApple(linked.appleRefreshToken!, env);
    } catch {
      return badGateway();
    }
  }
  return account.remove(hash, linked, names);
}

// 最後の 1 つは外さない。
async function unlink(request: Request, env: Env, provider: Partner['provider']): Promise<Response> {
  const limited = await limitByIp(request, env.SESSION_LIMITER);
  if (limited) return limited;
  const mine = await readLogin(request, env);
  if (!mine) return unauthorized();
  const name = mine.linked.links[provider];
  if (name === undefined) return new Response(null, { status: 204 });
  return Object.keys(mine.linked.links).length === 1 ? conflict() : remove(mine, [name], env);
}

async function deleteAccount(request: Request, env: Env): Promise<Response> {
  const limited = await limitByIp(request, env.SESSION_LIMITER);
  if (limited) return limited;
  const mine = await readLogin(request, env);
  return mine ? remove(mine, Object.values(mine.linked.links), env) : unauthorized();
}

type Handler = (request: Request, env: Env, match: RegExpMatchArray) => Response | Promise<Response>;

// 道筋の名前は、記録（log.ts）に出る決まった語。
const routes: { name: string; method: string[]; path: RegExp; handle: Handler }[] = [
  { name: 'invite_page', method: ['GET'], path: /^\/i$/, handle: () => showInvitePage() },
  { name: 'input_page', method: ['GET'], path: /^\/t$/, handle: () => new Response(inputPage, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer' } }) },
  { name: 'invite_create', method: ['POST'], path: /^\/api\/invitations$/, handle: createInvite },
  { name: 'invite_check', method: ['POST'], path: /^\/api\/invitations\/check$/, handle: checkInvite },
  { name: 'invite_answer', method: ['POST'], path: /^\/api\/invitations\/answer$/, handle: answerInvite },
  { name: 'invite_manage', method: ['GET', 'DELETE'], path: /^\/api\/invitations\/([^/]+)$/, handle: (request, env, match) => manageInvite(request, env, match[1]) },
  { name: 'sign_in', method: ['POST'], path: /^\/api\/session$/, handle: signIn },
  { name: 'sign_out', method: ['DELETE'], path: /^\/api\/session$/, handle: signOut },
  { name: 'sync', method: ['POST'], path: /^\/api\/sync$/, handle: sync },
  { name: 'link', method: ['POST'], path: /^\/api\/links$/, handle: link },
  { name: 'unlink', method: ['DELETE'], path: /^\/api\/links\/(google|apple)$/, handle: (request, env, match) => unlink(request, env, match[1] as Partner['provider']) },
  { name: 'account_delete', method: ['DELETE'], path: /^\/api\/account$/, handle: deleteAccount },
  { name: 'request_issue', method: ['POST'], path: /^\/api\/requests$/, handle: issue },
  { name: 'request_read', method: ['GET'], path: /^\/api\/requests\/([^/]+)$/, handle: (request, env, match) => receive(request, env, match[1]) },
  { name: 'answer_check', method: ['POST'], path: /^\/api\/answers\/check$/, handle: check },
  { name: 'answer', method: ['POST'], path: /^\/api\/answers$/, handle: answer },
];

const worker = {
  // 端末の通信が途中で切れても、始めた処理は最後まで行う。
  // 例外は、型の名前だけを記録して 500 を返す。例外の文は、値を含みうるので、プラットフォームの記録にも渡さない。
  async fetch(request: Request, env: Env, ctx: { waitUntil(promise: Promise<unknown>): void }): Promise<Response> {
    const { pathname } = new URL(request.url);
    let name = 'other';
    const response = (async () => {
      for (const candidate of routes) {
        const match = candidate.method.includes(request.method) ? pathname.match(candidate.path) : null;
        if (!match) continue;
        name = candidate.name;
        return await candidate.handle(request, env, match);
      }
      return notFound();
    })().then(
      (result) => {
        report(name, result.status);
        return result;
      },
      (error) => {
        reportException(name, error);
        return new Response(null, { status: 500 });
      },
    );
    ctx.waitUntil(response);
    return withCommonHeaders(await response);
  },
};

export default worker;
