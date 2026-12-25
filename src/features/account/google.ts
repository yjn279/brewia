import * as Crypto from 'expo-crypto';
import { openAuthSessionAsync } from 'expo-web-browser';
import { base64url } from '@/logic/base64url';
import { expo } from '../../../app.json';
import type { GoogleGrant } from './server';

/** Google のログインの画面。画面のテスト（e2e/run.sh）は、ビルドのときに手元の偽の画面へ替える。 */
const LOGIN_URL = process.env.EXPO_PUBLIC_GOOGLE_LOGIN_URL ?? 'https://accounts.google.com/o/oauth2/v2/auth';

/** ログインのあとに、ブラウザからアプリへ戻る先。Google は、クライアント ID と組になったバンドル ID で始まるものだけを通す。 */
const REDIRECT_URI = `${expo.ios.bundleIdentifier}:/oauthredirect`;

const randomText = () => base64url(Crypto.getRandomBytes(32));

/**
 * iPhone の標準のログイン用ブラウザで Google の画面を開き、1 回だけ使える引換コードを受け取る。利用者がやめたら null。
 * Google は、番号（openid）に名前かメールアドレスを添えて求めるように決めているので、名前（profile）を添える。アカウントは毎回選んでもらう。
 */
export async function askGoogle(): Promise<GoogleGrant | null> {
  const state = randomText();
  const codeVerifier = randomText();
  const challenge = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(codeVerifier));
  const query = new URLSearchParams({
    client_id: expo.extra.googleClientId, redirect_uri: REDIRECT_URI, response_type: 'code', scope: 'openid profile', prompt: 'select_account',
    code_challenge: base64url(new Uint8Array(challenge)), code_challenge_method: 'S256', state,
  });
  const result = await openAuthSessionAsync(`${LOGIN_URL}?${query}`, REDIRECT_URI);
  if (result.type !== 'success') return null;
  const answer = new URL(result.url).searchParams;
  if (answer.get('state') !== state) throw new Error('Google login returned an unexpected state');
  if (answer.get('error') === 'access_denied') return null;
  const code = answer.get('code');
  if (!code) throw new Error('Google login returned no code');
  return { provider: 'google', code, codeVerifier, redirectUri: REDIRECT_URI };
}
