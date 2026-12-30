import { useCallback, useState, type ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { AppText, CellGroup, GoogleMark, Header, Icon, Screen, Spinner, useTextScale } from '@/components';
import { CellSurface, SurfacePressable } from '@/components/Cell';
import { confirm, failed } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import type { Provider, SyncStatus } from '@/db';
import { useTheme } from '@/theme';
import { deleteAccount, link, signOut, unlink, useAccount } from './account';
import { CHECK_CONNECTION, deletionText, linkedText, PROVIDER_NAMES, PROVIDERS } from './model';

// Provider は、その相手を紐付けるか外す操作。
type Operation = Provider | 'signOut' | 'delete';

// work が false を返したら、利用者がやめたか、結果を知らせてあるので、ここでは知らせない。
type Run = (operation: Operation, work: () => Promise<boolean | void>, done: string, failure: [title: string, message: string]) => Promise<void>;

// アカウントの画面。相手ごとの、紐付けるか外す行、まだ送っていない記録の件数、ログアウト、離してアカウントの削除。
// 処理を終えるまで、行は押しても受けず、戻れない。ログインしていない状態になれば、マイページへ戻る。
export default function AccountScreen() {
  const { space } = useTheme();
  const current = useAccount();
  const [operation, setOperation] = useState<Operation | null>(null);
  // 画面に出すアカウント。処理中は始めたときのまま、ログアウトしてマイページへ移る間は最後のままにする。
  const [account, setAccount] = useState(current);
  if (operation === null && current && current !== account) setAccount(current);
  const signedOut = operation === null && !current;
  useFocusEffect(useCallback(() => { if (signedOut) router.dismissTo('/my-page'); }, [signedOut]));
  const busy = operation !== null || !current;

  const run: Run = async (next, work, done, failure) => {
    setOperation(next);
    try {
      if (await work() !== false) succeeded(done);
    } catch (cause) {
      failed(...failure, cause);
    } finally {
      setOperation(null);
    }
  };
  const leave = () => { void run('signOut', signOut, 'ログアウトしました', ['ログアウトできませんでした', 'もう一度押してください。']); };
  const confirmDelete = (status: SyncStatus) => confirm({
    title: 'アカウントを削除しますか？', message: deletionText(status), action: '削除する',
    onConfirm: () => { void run('delete', deleteAccount, 'アカウントを削除しました', ['アカウントを削除できませんでした', `ログインしたままです。${CHECK_CONNECTION}`]); },
  });

  return (
    <Screen header={<Header title="アカウント" busy={busy && !signedOut} onBack={() => router.back()} />}>
      {account && (
        <View style={{ gap: space.xl }}>
          <View style={{ gap: space.md }}>
            <CellGroup>
              {PROVIDERS.map((provider) => <ProviderRow key={provider} provider={provider} account={account} busy={busy} waiting={operation === provider} run={run} />)}
            </CellGroup>
            {account.unsent > 0 && <AppText variant="caption" tone="textMuted">{`未送信 ${account.unsent} 件`}</AppText>}
            <CellGroup><ActionRow label="ログアウト" busy={busy} waiting={operation === 'signOut'} onPress={leave} /></CellGroup>
          </View>
          <CellGroup><ActionRow label="アカウントを削除" danger busy={busy} waiting={operation === 'delete'} onPress={() => confirmDelete(account)} /></CellGroup>
        </View>
      )}
    </Screen>
  );
}

// 組の中の、中身を横に並べた面。onPress がなければ、面を消して読むだけにする。busy は処理中で、見た目を変えずに、押しても受けない。
function Tile({ label, value, hint, busy, onPress, style, children }: {
  label: string; value?: string; hint?: string; busy: boolean; onPress?: () => void; style: ViewStyle; children: ReactNode;
}) {
  const { space } = useTheme();
  return (
    <View style={{ flexGrow: 1 }}>
      <CellSurface shown={onPress !== undefined} />
      <SurfacePressable look={onPress ? 'cell' : 'none'} accessibilityRole={onPress ? 'button' : 'text'} accessibilityLanguage="ja-JP"
        accessibilityLabel={label} accessibilityValue={value === undefined ? undefined : { text: value }} accessibilityHint={hint}
        accessibilityState={onPress && { busy }} disabled={onPress && busy} onPress={onPress}
        style={[{ flexGrow: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg }, style]}>
        {children}
      </SurfacePressable>
    </View>
  );
}

// 語だけの操作の行。danger は危険色。waiting はこの行で始めた処理で、長引いたら右端に回る印を出す。
function ActionRow({ label, danger = false, busy, waiting, onPress }: { label: string; danger?: boolean; busy: boolean; waiting: boolean; onPress: () => void }) {
  const { size, space } = useTheme();
  return (
    <Tile label={label} busy={busy} onPress={onPress} style={{ gap: space.md, minHeight: size.button, paddingVertical: space.sm }}>
      <View style={{ flex: 1 }}><AppText variant="overline" tone={danger ? 'danger' : 'text'}>{label}</AppText></View>
      {waiting && <Spinner tone="textMuted" />}
    </Tile>
  );
}

// 相手を紐付けるか外す行。ただ 1 つ紐付いている相手は外せないので、読むだけにする。waiting はこの行で始めた処理で、長引いたら右の語の位置に回る印を出す。
function ProviderRow({ provider, account, busy, waiting, run }: { provider: Provider; account: SyncStatus; busy: boolean; waiting: boolean; run: Run }) {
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
    <Tile label={name} value={linked ? '紐付いています' : '紐付いていません'} hint={press && (linked ? '押すと外します' : '押すと紐付けます')} busy={busy} onPress={press}
      style={{ gap: space.md, minHeight: size.button, paddingVertical: space.sm }}>
      {provider === 'apple' ? <Icon name="apple" tone="text" scale={scale} /> : <GoogleMark scale={scale} />}
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <AppText maxScale={maxScale}>{name}</AppText>
        {linked && <Icon name="selected" tone="text" size="small" scale={scale} />}
      </View>
      {waiting ? <Spinner tone="textMuted">{word}</Spinner> : word}
    </Tile>
  );
}
