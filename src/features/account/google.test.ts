import { createHash } from 'node:crypto';
import { openAuthSessionAsync } from 'expo-web-browser';
import { askGoogle } from './google';

jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn() }));
jest.mock('expo-crypto', () => {
  const { createHash: hash, randomBytes } = jest.requireActual<typeof import('node:crypto')>('node:crypto');
  return {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    getRandomBytes: (count: number) => new Uint8Array(randomBytes(count)),
    digest: async (_: string, data: Uint8Array) => new Uint8Array(hash('sha256').update(data).digest()).buffer,
  };
});

const REDIRECT = 'com.yjn279.brewia:/oauthredirect';
const browser = openAuthSessionAsync as jest.MockedFunction<typeof openAuthSessionAsync>;
/** 開いた画面の問い合わせ文字列を受け取り、アプリへ戻る URL の問い合わせ文字列を返す。 */
const answer = (respond: (query: URLSearchParams) => Record<string, string>) => browser.mockImplementation(async (url) => (
  { type: 'success', url: `${REDIRECT}?${new URLSearchParams(respond(new URL(url).searchParams))}` }
));
const stateOf = (query: URLSearchParams) => query.get('state')!;

beforeEach(() => { browser.mockReset(); });

describe('Google のログイン', () => {
  it('番号と名前だけを求め、引換コードと、送った challenge のもとの verifier を返す', async () => {
    let asked = new URLSearchParams();
    answer((query) => { asked = query; return { state: stateOf(query), code: 'one-time' }; });
    const grant = await askGoogle();
    expect(browser).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/), REDIRECT);
    expect(Object.fromEntries(asked)).toEqual({
      client_id: expect.any(String), redirect_uri: REDIRECT, response_type: 'code', scope: 'openid profile', prompt: 'select_account',
      code_challenge: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), code_challenge_method: 'S256', state: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    });
    expect(grant).toEqual({ provider: 'google', code: 'one-time', codeVerifier: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), redirectUri: REDIRECT });
    expect(createHash('sha256').update(grant!.codeVerifier).digest('base64url')).toBe(asked.get('code_challenge'));
  });

  it('毎回、違う state と verifier を使う', async () => {
    const states: string[] = [];
    answer((query) => { states.push(stateOf(query)); return { state: stateOf(query), code: 'x' }; });
    const [first, second] = [await askGoogle(), await askGoogle()];
    expect(first!.codeVerifier).not.toBe(second!.codeVerifier);
    expect(new Set([...states, first!.codeVerifier, second!.codeVerifier]).size).toBe(4);
  });

  it('ブラウザを閉じるか、Google の画面で断ると null', async () => {
    browser.mockResolvedValue({ type: 'cancel' as never });
    expect(await askGoogle()).toBeNull();
    answer((query) => ({ state: stateOf(query), error: 'access_denied' }));
    expect(await askGoogle()).toBeNull();
  });

  it.each<[string, (query: URLSearchParams) => Record<string, string>]>([
    ['state が違う', () => ({ state: 'other', code: 'one-time' })],
    ['state がない', () => ({ code: 'one-time' })],
    ['ほかの誤り', (query) => ({ state: stateOf(query), error: 'server_error' })],
    ['コードがない', (query) => ({ state: stateOf(query) })],
  ])('%sなら例外で、例外の文に戻り先の中身を出さない', async (_, respond) => {
    answer(respond);
    const failure = await askGoogle().catch((cause: unknown) => cause) as Error;
    expect(failure.message).toContain('Google login returned');
    expect(failure.message).not.toContain('one-time');
  });
});
