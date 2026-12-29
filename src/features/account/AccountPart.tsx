import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Keyboard, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { AppleAuthenticationButton, AppleAuthenticationButtonStyle, AppleAuthenticationButtonType } from 'expo-apple-authentication';
import { AppText, Button, CellGroup, CellRow, Divider, Fold, GoogleMark, Icon, Spinner, useTextScale } from '@/components';
import { FieldName, SurfacePressable } from '@/components/Cell';
import { confirm, failed } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import type { Provider, SyncStatus } from '@/db';
import { createSignal } from '@/logic/signal';
import { useTheme } from '@/theme';
import { currentAccount, deleteAccount, link, signIn, signOut, unlink, useAccount } from './account';
import { deletionText, linkedText, PROVIDER_NAMES, PROVIDERS, syncNote } from './model';

const CHECK_CONNECTION = '通信の状態を確かめて、もう一度押してください。';

// 進めている処理の、始めたときのアカウント。処理は画面を離れても進むので、画面の外に持ち、開き直しても、終えるまで次の操作を受けない。
let kept: { account: SyncStatus | null } | null = null;
const changed = createSignal();
const keep = (next: typeof kept) => {
  kept = next;
  changed.notify();
};

// マイページの、自分の名前の欄（children）とログインの欄を収めた、まとまりの面。ログインの欄を押すと、すぐ下に、ログインしていなければログインのボタン、ログイン中はアカウントの操作が開き、もう一度押すと閉じる。
export function AccountPart({ disabled, children }: { disabled: boolean; children: ReactNode }) {
  const current = useAccount();
  const [open, setOpen] = useState(false);
  // 処理中は、終えるまで、欄も開いた所も替えない。
  const working = useSyncExternalStore(changed.subscribe, () => kept);
  const account = working ? working.account : current;
  const busy = disabled || working !== null;

  // work が false を返したら、利用者がやめたか、結果を知らせてあるので、ここでは知らせない。stays は、終えても開いたままにする操作。
  async function run(work: () => Promise<boolean | void>, done: string, failure: [title: string, message: string], stays = false) {
    // 名前を打っているあいだは、届いた記録を取り込めない。
    Keyboard.dismiss();
    keep({ account: currentAccount() });
    try {
      if (await work() === false) return;
      succeeded(done);
      setOpen(stays);
    } catch (cause) {
      failed(...failure, cause);
    } finally {
      keep(null);
    }
  }

  return (
    <View>
      <CellGroup>
        {children}
        <View>
          <AccountCell account={account} open={open} disabled={disabled} working={working !== null} onPress={() => { Keyboard.dismiss(); setOpen(!open); }} />
          <Fold style={{ overflow: 'hidden' }}>{open && account && <AccountActions account={account} busy={busy} run={run} />}</Fold>
        </View>
      </CellGroup>
      <Fold style={{ overflow: 'hidden' }}>
        {open && !account && (
          <SignInButtons busy={busy} onSignIn={(provider) => {
            void run(() => signIn(provider), 'ログインしました', ['ログインできませんでした', `この iPhone の記録はそのままです。${CHECK_CONNECTION}`]);
          }} />
        )}
      </Fold>
    </View>
  );
}

// まとまりの面の、中身を横に並べた行。onPress がなければ、読むだけにする。busy は処理中で、見た目を変えずに、押しても受けない。
function Tile({ label, value, hint, busy, onPress, style, children }: {
  label: string; value?: string; hint?: string; busy: boolean; onPress?: () => void; style: ViewStyle; children: ReactNode;
}) {
  const { space } = useTheme();
  return (
    <View style={{ flexGrow: 1 }}>
      <SurfacePressable look={onPress ? 'cell' : 'none'} accessibilityRole={onPress ? 'button' : 'text'} accessibilityLanguage="ja-JP"
        accessibilityLabel={label} accessibilityValue={value === undefined ? undefined : { text: value }} accessibilityHint={hint}
        accessibilityState={onPress && { busy }} disabled={onPress && busy} onPress={onPress}
        style={[{ flexGrow: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg }, style]}>
        {children}
      </SurfacePressable>
    </View>
  );
}

// 「ログイン」の欄。紐付いている相手と、最後の同期か送れていない件数を出し、右端の山形で、すぐ下が開いているかを示す。ログインしていなければ、ログインすると何ができるかを出す。
// 処理（working）が長引いたら、山形の場所に回る印を出す。
function AccountCell({ account, open, disabled, working, onPress }: { account: SyncStatus | null; open: boolean; disabled: boolean; working: boolean; onPress: () => void }) {
  const { layout, maxFontScale, size, space } = useTheme();
  // 文字と印の拡大は、下に開く行と同じ倍率で止める。
  const maxScale = maxFontScale.button;
  const stacked = useWindowDimensions().fontScale >= layout.stackFontScale;
  const text = account ? linkedText(account) : 'iPhone を替えても、同じ記録が出る';
  const note = account && syncNote(account);
  const noteText = note && <AppText variant="caption" tone="textMuted">{note}</AppText>;
  const mark = <Icon name={open ? 'collapse' : 'expand'} size="mark" scale={useTextScale('body', maxScale)} />;
  return (
    <Tile label="ログイン" value={[!account && 'ログインしていません', text, note, open && '開いています'].filter(Boolean).join('、')}
      hint={open ? undefined : account ? 'アカウントの操作を開きます' : 'ログインのボタンを開きます'} busy={disabled || working} onPress={onPress}
      style={{ gap: space.md, minHeight: size.field, paddingVertical: size.fieldInset }}>
      <View style={{ flex: 1, gap: space.hair }}>
        <FieldName label="ログイン" />
        <AppText maxScale={maxScale}>{text}</AppText>
        {stacked && noteText}
      </View>
      {!stacked && noteText}
      {working ? <Spinner tone="textMuted">{mark}</Spinner> : mark}
    </Tile>
  );
}

// ログインしていないときに開く所。サーバーに置くものと、ログインのボタン。
function SignInButtons({ busy, onSignIn }: { busy: boolean; onSignIn: (provider: Provider) => void }) {
  const { appleButtonFill, scheme, size, space } = useTheme();
  // Apple の標準のボタンは、端末の文字の設定に付いて変わらず、文字の大きさが高さで決まる。高さを文字の倍率で変え、Google のボタンもそろえる。
  const height = size.button * useTextScale('google');
  // 見える面の高さをそろえるために、枠は大きくし、はみ出す分を負の余白で消す。
  const appleHeight = height / appleButtonFill;
  return (
    <View style={{ gap: space.sm, paddingTop: space.sm }}>
      <AppText variant="caption" tone="textMuted">この iPhone の豆・記録・プリセットと、自分とゲストの名前を、Brewia のサーバーに置きます。メールアドレスは受け取りません。</AppText>
      <AppleAuthenticationButton buttonType={AppleAuthenticationButtonType.CONTINUE} buttonStyle={AppleAuthenticationButtonStyle[scheme === 'dark' ? 'WHITE' : 'WHITE_OUTLINE']}
        cornerRadius={height / 2} style={{ height: appleHeight, marginVertical: (height - appleHeight) / 2 }} pointerEvents={busy ? 'none' : 'auto'} onPress={() => { if (!busy) onSignIn('apple'); }} />
      <Button label="Google で続ける" tone="google" busy={busy} waiting={false} style={{ minHeight: height }} onPress={() => onSignIn('google')} />
    </View>
  );
}

// ログイン中に開く所。相手ごとの、紐付けるか外す行と、ログアウトとアカウントの削除。最後の 1 つの相手は外せないので、読むだけにする。
function AccountActions({ account, busy, run }: {
  account: SyncStatus; busy: boolean; run: (work: () => Promise<boolean | void>, done: string, failure: [title: string, message: string], stays?: boolean) => Promise<void>;
}) {
  const { maxFontScale, size, space } = useTheme();
  // 印と名前と右の語が 1 行に収まるように、文字と印の拡大を、ボタンの語と同じ倍率で止める。
  const maxScale = maxFontScale.button;
  const scale = useTextScale('body', maxScale);
  const row = (provider: Provider) => {
    const name = PROVIDER_NAMES[provider];
    const linked = account.links.includes(provider);
    const rest = linkedText({ ...account, links: account.links.filter((other) => other !== provider) });
    const add = () => { void run(() => link(provider), `${name} を紐付けました`, [`${name} を紐付けられませんでした`, CHECK_CONNECTION], true); };
    const remove = () => confirm({
      title: `${name} を外しますか？`, message: `記録はそのまま残ります。これからは ${rest} でログインします。ほかの iPhone はログアウトします。`, action: '外す',
      onConfirm: () => { void run(() => unlink(provider), `${name} を外しました`, [`${name} を外せませんでした`, CHECK_CONNECTION], true); },
    });
    const press = !linked ? add : rest ? remove : undefined;
    return (
      <View key={provider}>
        <Divider />
        <Tile label={name} value={linked ? '紐付いています' : '紐付いていません'} hint={press && (linked ? '押すと外します' : '押すと紐付けます')} busy={busy} onPress={press}
          style={{ gap: space.md, minHeight: size.button, paddingVertical: space.sm }}>
          {provider === 'apple' ? <Icon name="apple" tone="text" scale={scale} /> : <GoogleMark scale={scale} />}
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <AppText maxScale={maxScale}>{name}</AppText>
            {linked && <Icon name="selected" tone="text" size="small" scale={scale} />}
          </View>
          {press && <AppText variant="label" maxScale={maxScale} tone={linked ? 'textMuted' : 'text'}>{linked ? '外す' : '紐付ける'}</AppText>}
        </Tile>
      </View>
    );
  };
  const leave = () => { void run(signOut, 'ログアウトしました', ['ログアウトできませんでした', 'もう一度押してください。']); };
  const confirmDelete = () => confirm({
    title: 'アカウントを削除しますか？', message: deletionText(account), action: '削除する',
    onConfirm: () => { void run(deleteAccount, 'アカウントを削除しました', ['アカウントを削除できませんでした', `ログインしたままです。${CHECK_CONNECTION}`]); },
  });
  const center: ViewStyle = { minHeight: size.touch, justifyContent: 'center', paddingVertical: space.sm };
  return (
    <View>
      {PROVIDERS.map(row)}
      <View>
        <Divider />
        <CellRow>
          <Tile label="ログアウト" busy={busy} onPress={leave} style={center}><AppText variant="overline">ログアウト</AppText></Tile>
          <Tile label="アカウントを削除" busy={busy} onPress={confirmDelete} style={center}><AppText variant="overline" tone="danger">アカウントを削除</AppText></Tile>
        </CellRow>
      </View>
    </View>
  );
}
