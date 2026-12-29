import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { AppText, Blank, CellGroup, Fold, GoogleMark, Header, Icon, ListRow, Screen, Spinner, useTextScale } from '@/components';
import { SurfacePressable } from '@/components/Cell';
import { confirm } from '@/components/dialog';
import type { Provider, SyncStatus } from '@/db';
import { useTheme } from '@/theme';
import { deleteAccount, link, signOut, unlink } from './account';
import { CHECK_CONNECTION, deletionText, linkedText, PROVIDER_NAMES, PROVIDERS } from './model';
import { run, useAccountWork } from './work';

// アカウントの画面。相手ごとの、紐付けるか外す行、まだ送っていない記録の件数、ログアウト、アカウントの削除。
// ログインしていない状態になるか、ログインせずにリンクで開くと、マイページへ移る。届いた記録の取り込みは止めない（止めると、記録を持つ相手を紐付けられない）。
export default function AccountScreen() {
  const { space } = useTheme();
  const { account, operation } = useAccountWork();
  const signedOut = account === null;
  useFocusEffect(useCallback(() => { if (signedOut) router.dismissTo('/my-page'); }, [signedOut]));
  // マイページへ移る動きのあいだは、最後の中身を出したままにする。
  const [shown, setShown] = useState(account);
  if (account && account !== shown) setShown(account);
  const busy = operation !== null || !account;

  const leave = () => { void run('signOut', signOut, 'ログアウトしました', ['ログアウトできませんでした', 'もう一度押してください。']); };
  const confirmDelete = (status: SyncStatus) => confirm({
    title: 'アカウントを削除しますか？', message: deletionText(status), action: '削除する',
    onConfirm: () => { void run('delete', deleteAccount, 'アカウントを削除しました', ['アカウントを削除できませんでした', `ログインしたままです。${CHECK_CONNECTION}`]); },
  });
  return (
    <Screen header={<Header title="アカウント" onBack={() => router.back()} />}>
      {!shown ? <Blank /> : (
        <View style={{ gap: space.xl }}>
          <View style={{ gap: space.sm }}>
            <View>
              <CellGroup>
                {PROVIDERS.map((provider) => <ProviderRow key={provider} provider={provider} account={shown} busy={busy} waiting={operation === provider} />)}
              </CellGroup>
              <Fold>{shown.unsent > 0 && <AppText variant="caption" tone="textMuted" style={{ paddingTop: space.sm }}>{`まだ送っていない記録 ${shown.unsent} 件`}</AppText>}</Fold>
            </View>
            <CellGroup><ListRow title="ログアウト" busy={busy} trailing={operation === 'signOut' && <Spinner tone="textMuted" />} onPress={leave} /></CellGroup>
          </View>
          <CellGroup><ListRow title="アカウントを削除" danger busy={busy} trailing={operation === 'delete' && <Spinner tone="textMuted" />} onPress={() => confirmDelete(shown)} /></CellGroup>
        </View>
      )}
    </Screen>
  );
}

// 相手を紐付けるか外す行。ただ 1 つ紐付いている相手は外せないので、読むだけにする。busy は処理中で、見た目を変えずに、押しても受けない。waiting はこの行で始めた処理で、長引いたら右の語の位置に回る印を出す。
function ProviderRow({ provider, account, busy, waiting }: { provider: Provider; account: SyncStatus; busy: boolean; waiting: boolean }) {
  const { maxFontScale, size, space } = useTheme();
  // 印と名前と右の語が 1 行に収まるように、文字と印の拡大を、ボタンの語と同じ倍率で止める。
  const maxScale = maxFontScale.button;
  const scale = useTextScale('body', maxScale);
  const name = PROVIDER_NAMES[provider];
  const linked = account.links.includes(provider);
  const rest = linkedText({ ...account, links: account.links.filter((other) => other !== provider) });
  const add = () => { void run(provider, () => link(provider), `${name} を紐付けました`, [`${name} を紐付けられませんでした`, CHECK_CONNECTION]); };
  const remove = () => confirm({
    title: `${name} を外しますか？`, message: `記録はそのまま残ります。これからは ${rest} でログインします。ほかの iPhone はログアウトします。`, action: '外す',
    onConfirm: () => { void run(provider, () => unlink(provider), `${name} を外しました`, [`${name} を外せませんでした`, CHECK_CONNECTION]); },
  });
  const press = !linked ? add : rest ? remove : undefined;
  const word = press && <AppText variant="label" maxScale={maxScale} tone={linked ? 'textMuted' : 'text'}>{linked ? '外す' : '紐付ける'}</AppText>;
  return (
    <SurfacePressable look={press ? 'cell' : 'none'} accessibilityRole={press ? 'button' : 'text'} accessibilityLanguage="ja-JP"
      accessibilityLabel={name} accessibilityValue={{ text: linked ? '紐付いています' : '紐付いていません' }} accessibilityHint={press && (linked ? '押すと外します' : '押すと紐付けます')}
      accessibilityState={press && { busy }} disabled={press && busy} onPress={press}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.button, paddingHorizontal: space.lg, paddingVertical: space.sm }}>
      {provider === 'apple' ? <Icon name="apple" tone="text" scale={scale} /> : <GoogleMark scale={scale} />}
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <AppText maxScale={maxScale}>{name}</AppText>
        {linked && <Icon name="selected" tone="text" size="small" scale={scale} />}
      </View>
      {waiting ? <Spinner tone="textMuted">{word}</Spinner> : word}
    </SurfacePressable>
  );
}
