import { View } from 'react-native';
import { AppleAuthenticationButton, AppleAuthenticationButtonStyle, AppleAuthenticationButtonType } from 'expo-apple-authentication';
import { router } from 'expo-router';
import { AppText, Button, CellGroup, ListRow, Section, useTextScale } from '@/components';
import type { Provider } from '@/db';
import { useTheme } from '@/theme';
import { signIn } from './account';
import { CHECK_CONNECTION, linkedText } from './model';
import { run, useAccountWork } from './work';

// マイページの「アカウント」のまとまり。ログインしていなければログインのボタン、ログイン中はアカウントの画面へ進む行。ログインしているかどうかが決まるまでは出さない。
export function AccountPart() {
  const { account, operation } = useAccountWork();
  if (account === undefined) return null;
  const working = operation !== null;
  return (
    <Section title="アカウント" busy={working}>
      {account ? (
        <CellGroup>
          <ListRow title="アカウント" description={<AppText variant="caption" tone="textMuted">{linkedText(account)}</AppText>} accessibilityValue={linkedText(account)}
            mark="next" onPress={() => router.push('/account')} />
        </CellGroup>
      ) : <SignInButtons busy={working} />}
    </Section>
  );
}

// サーバーに置くものと、ログインのボタン。
function SignInButtons({ busy }: { busy: boolean }) {
  const { appleButtonFill, scheme, size, space } = useTheme();
  // Apple の標準のボタンは、端末の文字の設定に付いて変わらず、文字の大きさが高さで決まる。高さを文字の倍率で変え、Google のボタンもそろえる。
  const height = size.button * useTextScale('google');
  // 見える面の高さをそろえるために、枠は大きくし、はみ出す分を負の余白で消す。
  const appleHeight = height / appleButtonFill;
  const start = (provider: Provider) => {
    void run('signIn', () => signIn(provider), 'ログインしました', ['ログインできませんでした', `この iPhone の記録はそのままです。${CHECK_CONNECTION}`]);
  };
  return (
    <View style={{ gap: space.sm }}>
      <AppText variant="caption" tone="textMuted">この iPhone の豆・記録・プリセットと、自分とゲストの名前を、Brewia のサーバーに置きます。メールアドレスは受け取りません。</AppText>
      <AppleAuthenticationButton buttonType={AppleAuthenticationButtonType.CONTINUE} buttonStyle={AppleAuthenticationButtonStyle[scheme === 'dark' ? 'WHITE' : 'WHITE_OUTLINE']}
        cornerRadius={height / 2} style={{ height: appleHeight, marginVertical: (height - appleHeight) / 2 }} pointerEvents={busy ? 'none' : 'auto'} onPress={() => start('apple')} />
      <Button label="Google で続ける" tone="google" busy={busy} waiting={false} style={{ minHeight: height }} onPress={() => start('google')} />
    </View>
  );
}
