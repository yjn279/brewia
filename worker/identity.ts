// ログインの相手（Google と Apple）との、サーバーどうしのやり取り。相手から直接受け取るので、返事の署名は確かめない。
import { expo } from '../app.json';
import { base64url, parseObject } from './payload';

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const APPLE_ORIGIN = 'https://appleid.apple.com';
const { bundleIdentifier, appleTeamId } = expo.ios;
const CLIENT_SECRET_TTL_SECONDS = 5 * 60;

// Apple でサインインの秘密鍵（.p8 の中身そのまま）と、その番号。
export type AppleKey = { APPLE_PRIVATE_KEY: string; APPLE_KEY_ID: string };

// アプリが相手から受け取った、1 回だけ使える引換コード。
type Grant =
  | { provider: 'google'; code: string; codeVerifier: string; redirectUri: string }
  | { provider: 'apple'; code: string };

export type Provider = Grant['provider'];

// user は、相手の名前と、相手が付けた利用者の番号。appleRefreshToken は、アカウントの削除を Apple へ伝えるための値で、Google なら null。
export type Identity = { user: string; appleRefreshToken: string | null };

export function parseGrant(value: unknown): Grant | null {
  const google = parseObject(value, ['provider', 'code', 'codeVerifier', 'redirectUri']);
  const grant = google ?? parseObject(value, ['provider', 'code']);
  if (!grant || grant.provider !== (google ? 'google' : 'apple')) return null;
  if (Object.values(grant).some((text) => typeof text !== 'string' || text === '')) return null;
  if (google && !(google.redirectUri as string).startsWith(`${bundleIdentifier}:/`)) return null;
  return grant as Grant;
}

type Tokens = { sub: string; refreshToken: unknown };

// 引換コードを引き換える。相手がコードを認めなければ null。届かない・設定の誤り・知らない返事は投げる。
async function exchange(url: string, parameters: Record<string, string>): Promise<Tokens | null> {
  const response = await fetch(url, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', ...parameters }) });
  const body = await response.json();
  if (response.status === 400 && body.error === 'invalid_grant') return null;
  if (!response.ok) throw new Error(`引換コードの引き換えが ${response.status} で失敗しました`);
  const claims = body.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const { sub } = JSON.parse(atob(claims));
  if (typeof sub !== 'string' || sub === '') throw new Error('利用者の番号がありません');
  return { sub, refreshToken: body.refresh_token };
}

// Apple へ名乗るための、短いあいだだけ使える署名つきの値（ES256 の JWT）。
async function appleClientSecret({ APPLE_PRIVATE_KEY, APPLE_KEY_ID }: AppleKey): Promise<string> {
  const encoder = new TextEncoder();
  const encode = (value: object) => base64url(encoder.encode(JSON.stringify(value)));
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: appleTeamId, iat: now, exp: now + CLIENT_SECRET_TTL_SECONDS, aud: APPLE_ORIGIN, sub: bundleIdentifier };
  const signed = `${encode({ alg: 'ES256', kid: APPLE_KEY_ID })}.${encode(claims)}`;
  const der = Uint8Array.from(atob(APPLE_PRIVATE_KEY.replace(/-----[^-]+-----|\s/g, '')), (char) => char.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(signed));
  return `${signed}.${base64url(new Uint8Array(signature))}`;
}

// 引換コードから、だれかを知る。相手がコードを認めなければ null。ほかの失敗は投げる。
export async function identify(grant: Grant, appleKey: AppleKey): Promise<Identity | null> {
  if (grant.provider === 'google') {
    const tokens = await exchange(GOOGLE_TOKEN_URL, {
      client_id: expo.extra.googleClientId, code: grant.code, code_verifier: grant.codeVerifier, redirect_uri: grant.redirectUri,
    });
    return tokens && { user: `google:${tokens.sub}`, appleRefreshToken: null };
  }
  const tokens = await exchange(`${APPLE_ORIGIN}/auth/token`, {
    client_id: bundleIdentifier, client_secret: await appleClientSecret(appleKey), code: grant.code,
  });
  if (!tokens) return null;
  if (typeof tokens.refreshToken !== 'string') throw new Error('Apple へ取り消しを伝えるための値がありません');
  return { user: `apple:${tokens.sub}`, appleRefreshToken: tokens.refreshToken };
}

// アカウントの削除を Apple へ伝える。渡した値がすでに無効なら（iPhone の設定で「Apple でサインイン」を止めたあとなど）、取り消し済みなので成功とする。伝わらなければ投げる。
export async function revokeApple(refreshToken: string, appleKey: AppleKey): Promise<void> {
  const body = new URLSearchParams({
    client_id: bundleIdentifier, client_secret: await appleClientSecret(appleKey), token: refreshToken, token_type_hint: 'refresh_token',
  });
  const response = await fetch(`${APPLE_ORIGIN}/auth/revoke`, { method: 'POST', body });
  if (response.status === 400 && (await response.json()).error === 'invalid_grant') return;
  if (!response.ok) throw new Error(`Apple への取り消しが ${response.status} で失敗しました`);
}
