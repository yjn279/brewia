import { useState } from 'react';
import { Keyboard, View } from 'react-native';
import { AppleAuthenticationButton, AppleAuthenticationButtonStyle, AppleAuthenticationButtonType } from 'expo-apple-authentication';
import { router } from 'expo-router';
import { AppText, Button, Icon, ListRow, Spinner, useTextScale } from '@/components';
import { failed } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import type { Provider } from '@/db';
import { useTheme } from '@/theme';
import { signIn, useAccount } from './account';
import { CHECK_CONNECTION, linkedText } from './model';

// メニューのアカウントの所。ログインしていなければログインのボタン、ログイン中はアカウントの画面へ移る行。
export function AccountPart() {
  const account = useAccount();
  const scale = useTextScale('label');
  // ログインは、初めての同期を終えるまでが 1 つの処理で、終えるまでボタンを出したままにする。
  const [busy, setBusy] = useState(false);

  async function start(provider: Provider) {
    // 名前を打っているあいだは、届いた記録を取り込めない。
    Keyboard.dismiss();
    setBusy(true);
    try {
      // false は、利用者がやめた。
      if (await signIn(provider)) succeeded('ログインしました');
    } catch (cause) {
      failed('ログインできませんでした', `この iPhone の記録はそのままです。${CHECK_CONNECTION}`, cause);
    } finally {
      setBusy(false);
    }
  }

  if (!account || busy) return <SignInButtons busy={busy} onSignIn={(provider) => { void start(provider); }} />;
  return (
    <ListRow title="アカウント" description={<AppText variant="caption" tone="textMuted">{linkedText(account)}</AppText>} accessibilityValue={linkedText(account)}
      trailing={<Icon name="next" size="mark" scale={scale} />} onPress={() => router.push('/account')} />
  );
}

// サーバーに置くものと、ログインのボタン。処理が長引いたら、下に回る印を出す。
function SignInButtons({ busy, onSignIn }: { busy: boolean; onSignIn: (provider: Provider) => void }) {
  const { appleButtonFill, scheme, size, space } = useTheme();
  // Apple の標準のボタンは、端末の文字の設定に付いて変わらず、文字の大きさが高さで決まる。高さを文字の倍率で変え、Google のボタンもそろえる。
  const height = size.button * useTextScale('google');
  // 見える面の高さをそろえるために、枠は大きくし、はみ出す分を負の余白で消す。
  const appleHeight = height / appleButtonFill;
  return (
    <View style={{ gap: space.md }}>
      <AppText variant="caption" tone="textMuted">この iPhone の豆・記録・プリセットと、自分とゲストの名前を、Brewia のサーバーに置きます。メールアドレスは受け取りません。</AppText>
      <AppleAuthenticationButton buttonType={AppleAuthenticationButtonType.CONTINUE} buttonStyle={AppleAuthenticationButtonStyle[scheme === 'dark' ? 'WHITE' : 'WHITE_OUTLINE']}
        cornerRadius={height / 2} style={{ height: appleHeight, marginVertical: (height - appleHeight) / 2 }} pointerEvents={busy ? 'none' : 'auto'} onPress={() => { if (!busy) onSignIn('apple'); }} />
      <Button label="Google で続ける" tone="google" busy={busy} waiting={false} style={{ minHeight: height }} onPress={() => onSignIn('google')} />
      {busy && <Spinner tone="textMuted" />}
    </View>
  );
}
