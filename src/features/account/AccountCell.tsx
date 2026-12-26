import { useState, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { AppleAuthenticationButton, AppleAuthenticationButtonStyle, AppleAuthenticationButtonType } from 'expo-apple-authentication';
import { AppText, Button, ChoiceCell, Header, IconButton, Screen, Sheet, SheetPages, Spinner, useTextScale, WebLink } from '@/components';
import { confirm, failed } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import type { Provider, SyncStatus } from '@/db';
import { datesOf } from '@/logic/dates';
import { useTheme } from '@/theme';
import storeJson from '../../../store.config.json';
import { deleteAccount, signIn, signOut, useAccount } from './account';
import { deletionText, PROVIDER_NAMES, storedText, syncNote } from './model';

// メニューの「ログイン」の欄。使っているログインの相手（ログインしていなければ「-」）と、最後の同期か、送れていない件数を出し、押すとログインの面が下から出る。
export function AccountCell({ disabled }: { disabled: boolean }) {
  const { layout, space } = useTheme();
  const stacked = useWindowDimensions().fontScale >= layout.stackFontScale;
  const account = useAccount();
  const name = account && PROVIDER_NAMES[account.provider];
  const note = account && syncNote(account);
  const noteText = note && <AppText variant="caption" tone="textMuted">{note}</AppText>;
  return (
    <ChoiceCell label="ログイン" name="ログイン" spoken={[name ?? 'ログインしていません', note].filter(Boolean).join('、')} hint={account ? 'アカウントの操作を開きます' : 'ログインの画面を開きます'}
      disabled={disabled} trailing={!stacked && <View accessibilityElementsHidden>{noteText}</View>} sheet={(state) => <AccountSheet {...state} account={account} />}>
      <View style={{ gap: space.hair }}>
        <AppText>{name ?? '-'}</AppText>
        {stacked && noteText}
      </View>
    </ChoiceCell>
  );
}

// ログインの面。ログインしていなければ、何が起きるかとログインのボタン、ログイン中は、アカウントのようすとログアウト・削除を出す。どれも、終えると面を閉じる。
function AccountSheet({ open, onClose, account }: { open: boolean; onClose: () => void; account: SyncStatus | null }) {
  // 進めている操作。ログインなら、その相手。
  const [busy, setBusy] = useState<Provider | 'leave' | null>(null);
  // work が false を返したら、利用者がやめたか、結果を知らせてあるので、ここでは知らせない。
  async function run(kind: Provider | 'leave', work: () => Promise<boolean | void>, done: string, failure: [title: string, message: string]) {
    setBusy(kind);
    try {
      if (await work() === false) return;
      succeeded(done);
      onClose();
    } catch (cause) {
      failed(...failure, cause);
    } finally {
      setBusy(null);
    }
  }
  const close = <IconButton icon="close" label="閉じる" onPress={onClose} />;
  return (
    <Sheet open={open} onClose={onClose} imports>
      {/* 初めての同期が終わるまでは、待っている印の出たログインのボタンを残す。 */}
      <SheetPages next={account && (busy === null || busy === 'leave') && (
        <AccountPage account={account} close={close} busy={busy !== null}
          onSignOut={() => { void run('leave', signOut, 'ログアウトしました', ['ログアウトできませんでした', 'もう一度押してください。']); }}
          onDelete={() => { void run('leave', deleteAccount, 'アカウントを削除しました', ['アカウントを削除できませんでした', 'ログインしたままです。通信の状態を確かめて、もう一度押してください。']); }} />
      )}>
        <SignInPage close={close} busy={busy}
          onSignIn={(provider) => { void run(provider, () => signIn(provider), 'ログインしました', ['ログインできませんでした', 'この iPhone の記録はそのままです。通信の状態を確かめて、もう一度押してください。']); }} />
      </SheetPages>
    </Sheet>
  );
}

function SignInPage({ close, busy, onSignIn }: { close: ReactNode; busy: Provider | 'leave' | null; onSignIn: (provider: Provider) => void }) {
  const { appleButtonFill, scheme, size, space } = useTheme();
  // Apple の標準のボタンは、端末の文字の設定に付いて変わらず、文字の大きさが高さで決まる。高さを文字の倍率で変え、Google のボタンもそろえる。
  const height = size.button * useTextScale('google');
  // 見える面の高さをそろえるために、枠は大きくし、はみ出す分を負の余白で消す。
  const appleHeight = height / appleButtonFill;
  const buttons = (
    <View style={{ gap: space.md }}>
      <AppleAuthenticationButton buttonType={AppleAuthenticationButtonType.CONTINUE} buttonStyle={AppleAuthenticationButtonStyle[scheme === 'dark' ? 'WHITE' : 'WHITE_OUTLINE']}
        cornerRadius={height / 2} style={{ height: appleHeight, marginVertical: (height - appleHeight) / 2 }} pointerEvents={busy === null ? 'auto' : 'none'} onPress={() => { if (busy === null) onSignIn('apple'); }} />
      <Button label="Google で続ける" tone="google" busy={busy !== null} waiting={busy === 'google'} style={{ minHeight: height }} onPress={() => onSignIn('google')} />
      {/* Apple の標準のボタンの中には出せないので、2 つのボタンの下に出す。 */}
      {busy === 'apple' && <View style={{ position: 'absolute', top: '100%', left: 0, right: 0, height: size.touch, justifyContent: 'center' }}><Spinner tone="textMuted" /></View>}
    </View>
  );
  return (
    <Screen header={<Header title="ログイン">{close}</Header>} footer={buttons}>
      {/* 主ボタンのすぐ上に寄せる。 */}
      <View style={{ marginTop: 'auto', gap: space.md }}>
        <AppText>ログインすると、iPhone を替えても、2 台で使っても、同じ記録が出ます。</AppText>
        <AppText variant="caption" tone="textMuted">そのために、この iPhone にある豆、記録、プリセットと、自分とゲストの名前を、ログインしたアカウントの記録として Brewia のサーバーに置きます。メールアドレスは受け取りません。</AppText>
        <WebLink title="プライバシーポリシー" url={storeJson.apple.info.ja.privacyPolicyUrl} />
      </View>
    </Screen>
  );
}

function AccountPage({ account, close, busy, onSignOut, onDelete }: { account: SyncStatus; close: ReactNode; busy: boolean; onSignOut: () => void; onDelete: () => void }) {
  const { space } = useTheme();
  const stored = storedText(account);
  const synced = account.syncedAt === null ? null : datesOf(account.syncedAt);
  const confirmDelete = () => confirm({
    title: 'アカウントを削除しますか？', message: deletionText(account), action: '削除する', onConfirm: onDelete,
  });
  return (
    <Screen header={<Header title="ログイン">{close}</Header>} footer={<Button label="ログアウト" tone="surface" busy={busy} onPress={onSignOut} />}>
      <View style={{ gap: space.xl }}>
        <Fact name="使っているアカウント" value={PROVIDER_NAMES[account.provider]} />
        <Fact name="サーバーにあるもの" value={stored || '-'} spoken={stored || 'なし'} />
        <Fact name="最後の同期" value={synced ? `${synced.date} ${synced.time}` : '-'} spoken={synced?.spokenDate ?? 'まだ'} />
        <Button label="アカウントを削除" tone="danger" size="small" busy={busy} onPress={confirmDelete} />
      </View>
    </Screen>
  );
}

// 読むだけの、名前と値の組。
function Fact({ name, value, spoken = value }: { name: string; value: string; spoken?: string }) {
  return (
    <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={name} accessibilityValue={{ text: spoken }} style={{ gap: useTheme().space.hair }}>
      <AppText variant="caption" tone="textMuted">{name}</AppText>
      <AppText>{value}</AppText>
    </View>
  );
}
