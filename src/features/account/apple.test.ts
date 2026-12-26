import { getCredentialStateAsync, signInAsync } from 'expo-apple-authentication';
import { appleLinkOf, askApple, isAppleStopped } from './apple';

jest.mock('expo-apple-authentication', () => ({
  signInAsync: jest.fn(), getCredentialStateAsync: jest.fn(), AppleAuthenticationCredentialState: { REVOKED: 0, AUTHORIZED: 1, NOT_FOUND: 2, TRANSFERRED: 3 },
}));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: async (_: string, text: string) => jest.requireActual<typeof import('node:crypto')>('node:crypto').createHash('sha256').update(text).digest('hex'),
}));

const screen = signInAsync as jest.MockedFunction<typeof signInAsync>;
const credentialState = getCredentialStateAsync as jest.MockedFunction<typeof getCredentialStateAsync>;
const credential = {
  user: '0012.ab', authorizationCode: 'one-time', identityToken: 'token', state: null, fullName: null, email: null, realUserStatus: 2,
};

describe('Apple のログイン', () => {
  it('名前もメールアドレスも求めず、引換コードと利用者の番号だけを返す', async () => {
    screen.mockResolvedValue(credential);
    expect(await askApple()).toEqual({ grant: { provider: 'apple', code: 'one-time' }, user: '0012.ab' });
    expect(screen).toHaveBeenCalledWith({ requestedScopes: [] });
  });

  it('利用者がやめると、どちらも null', async () => {
    screen.mockRejectedValue(Object.assign(new Error('canceled'), { code: 'ERR_REQUEST_CANCELED' }));
    expect(await askApple()).toEqual({ grant: null, user: null });
  });

  it('ほかの失敗と、コードがないときは例外で、例外の文に受け取った中身を出さない', async () => {
    screen.mockRejectedValue(Object.assign(new Error('unknown'), { code: 'ERR_REQUEST_UNKNOWN' }));
    await expect(askApple()).rejects.toThrow('unknown');
    screen.mockResolvedValue({ ...credential, authorizationCode: null });
    const failure = await askApple().catch((cause: unknown) => cause) as Error;
    expect(failure.message).toBe('Apple login returned no code');
  });

  it.each([[0, true], [1, false], [2, false], [3, false]])('iPhone の答えが %s なら、止められているかは %s', async (state, stopped) => {
    credentialState.mockResolvedValue(state);
    expect(await isAppleStopped('0012.ab')).toBe(stopped);
    expect(credentialState).toHaveBeenCalledWith('0012.ab');
  });

  it('サーバーで指す名前は、apple:<利用者の番号> の SHA-256', async () => {
    expect(await appleLinkOf('0012.ab')).toBe('b0f4b086847a600817ffe29217ba911be3ae33da48ba9a0a1bbd83234d1fa3bb');
  });
});
