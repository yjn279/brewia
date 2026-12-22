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

async function route(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === '/t') {
    const page = await env.ASSETS.fetch(request);
    const headers = new Headers(page.headers);
    headers.set('Referrer-Policy', 'no-referrer');
    return new Response(page.body, { status: page.status, statusText: page.statusText, headers });
  }
  return new Response(null, { status: 404 });
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    return withCommonHeaders(await route(request, env));
  },
};

export default worker;
