import { useSyncExternalStore } from 'react';
import { Keyboard, View } from 'react-native';
import { AppleAuthenticationButton, AppleAuthenticationButtonStyle, AppleAuthenticationButtonType } from 'expo-apple-authentication';
import { router } from 'expo-router';
import { AppText, Button, CellGroup, ListRow, Spinner, useTextScale } from '@/components';
import { failed } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import type { Provider } from '@/db';
import { createSignal } from '@/logic/signal';
import { useTheme } from '@/theme';
import { signIn, useAccount } from './account';
import { CHECK_CONNECTION, linkedText } from './model';

// ログインは、初めての同期を終えるまでが 1 つの処理。画面を離れても進むので、画面の外に持ち、開き直しても、終えるまで次の操作を受けない。
let signingIn = false;
const changed = createSignal();
const setSigningIn = (next: boolean) => {
  signingIn = next;
  changed.notify();
};

// マイページのアカウントの所。ログインしていなければログインのボタン、ログイン中はアカウントの画面へ移る行。
export function AccountPart() {
  const account = useAccount();
  // ログインを終えるまで、ボタンを出したままにする。
  const busy = useSyncExternalStore(changed.subscribe, () => signingIn);

  async function start(provider: Provider) {
    // 名前を打っているあいだは、届いた記録を取り込めない。
    Keyboard.dismiss();
    setSigningIn(true);
    try {
      // false は、利用者がやめた。
      if (await signIn(provider)) succeeded('ログインしました');
    } catch (cause) {
      failed('ログインできませんでした', `この iPhone の記録はそのままです。${CHECK_CONNECTION}`, cause);
    } finally {
      setSigningIn(false);
    }
  }

  if (!account || busy) return <SignInButtons busy={busy} onSignIn={(provider) => { void start(provider); }} />;
  return (
    <CellGroup>
      <ListRow title="アカウント" description={<AppText variant="caption" tone="textMuted">{linkedText(account)}</AppText>} accessibilityValue={linkedText(account)}
        mark="next" onPress={() => router.push('/account')} />
    </CellGroup>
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
    <View style={{ gap: space.gap }}>
      <AppText variant="caption" tone="textMuted" style={{ paddingHorizontal: space.face }}>この iPhone の豆・記録・プリセットと、自分とゲストの名前を、Brewia のサーバーに置きます。メールアドレスは受け取りません。</AppText>
      <AppleAuthenticationButton buttonType={AppleAuthenticationButtonType.CONTINUE} buttonStyle={AppleAuthenticationButtonStyle[scheme === 'dark' ? 'WHITE' : 'WHITE_OUTLINE']}
        cornerRadius={height / 2} style={{ height: appleHeight, marginVertical: (height - appleHeight) / 2 }} pointerEvents={busy ? 'none' : 'auto'} onPress={() => { if (!busy) onSignIn('apple'); }} />
      <Button label="Google で続ける" tone="google" busy={busy} waiting={false} style={{ minHeight: height }} onPress={() => onSignIn('google')} />
      {busy && <Spinner tone="textMuted" />}
    </View>
  );
}
