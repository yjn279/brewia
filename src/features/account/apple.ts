import { AppleAuthenticationCredentialState, getCredentialStateAsync, signInAsync } from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import type { AppleGrant } from './server';

/**
 * iPhone の標準の Apple の画面を開き、1 回だけ使える引換コードと、Apple が付けた利用者の番号を受け取る。利用者がやめたら、どちらも null。
 * 名前もメールアドレスも求めない。
 */
export async function askApple(): Promise<{ grant: AppleGrant | null; user: string | null }> {
  try {
    const { authorizationCode, user } = await signInAsync({ requestedScopes: [] });
    if (!authorizationCode) throw new Error('Apple login returned no code');
    return { grant: { provider: 'apple', code: authorizationCode }, user };
  } catch (cause) {
    if ((cause as { code?: unknown }).code === 'ERR_REQUEST_CANCELED') return { grant: null, user: null };
    throw cause;
  }
}

/** user の人が、iPhone の設定などで、Brewia への「Apple でサインイン」を止めているか。 */
export async function isAppleStopped(user: string): Promise<boolean> {
  return await getCredentialStateAsync(user) === AppleAuthenticationCredentialState.REVOKED;
}

/** user の人の紐付けを、サーバーで指す名前。 */
export const appleLinkOf = (user: string): Promise<string> => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `apple:${user}`);
