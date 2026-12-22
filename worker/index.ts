// 味わいの受け渡し口。/api/* と /t だけをこの Worker が先に受け、ほかの公開ページは静的なアセットとして配られる。

type KVNamespace = {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options: { expirationTtl: number }): Promise<void>;
};

type RateLimiter = {
  limit(options: { key: string }): Promise<{ success: boolean }>;
};

type Assets = {
  fetch(request: Request): Promise<Response>;
};

export type Env = {
  REQUESTS: KVNamespace;
  ISSUE_LIMITER: RateLimiter;
  ANSWER_LIMITER: RateLimiter;
  ASSETS: Assets;
};

// Worker のすべての応答に付ける。検索に載せず、途中で保存させない。
function withCommonHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('X-Robots-Tag', 'noindex');
  headers.set('Cache-Control', 'no-store');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

const TTL_SECONDS = 7 * 24 * 60 * 60;
const ID_PATTERN = /^[0-9a-f]{64}$/;

type Answer = {
  taste: { strength: number; bias: number };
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

// 一致する文字の数で時間が変わらないよう、長い方の長さまで途中で抜けずに比べる。
function constantTimeEqual(a: string, b: string): boolean {
  const length = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < length; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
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

async function route(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === '/t') {
    const page = await env.ASSETS.fetch(request);
    const headers = new Headers(page.headers);
    headers.set('Referrer-Policy', 'no-referrer');
    return new Response(page.body, { status: page.status, statusText: page.statusText, headers });
  }
  if (pathname === '/api/requests' && request.method === 'POST') return issue(request, env);
  const receiving = pathname.match(/^\/api\/requests\/([^/]+)$/);
  if (receiving && request.method === 'GET') return receive(request, env, receiving[1]);
  return notFound();
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    return withCommonHeaders(await route(request, env));
  },
};

export default worker;
