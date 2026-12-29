import { useCallback, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { AppText, Blank, Button, ListRow, Screen, TasteHistoryMark, TextButton, WebLink } from '@/components';
import { confirm, failed } from '@/components/dialog';
import { askGear, forgetGear } from '@/components/gear';
import { notifyImported } from '@/components/imports';
import { usePageLoad } from '@/components/TabPager';
import { describeHistory } from '@/components/taste';
import { forgetTips, resetTips } from '@/components/tips';
import { clearAll, listBeans, listBrews, listPeople, listPresets, loadTimerSession } from '@/db';
import { personOf, SELF_ID } from '@/domain/people';
import type { Person } from '@/domain/types';
import { signOut, useAccount } from '@/features/account/account';
import { AccountPart } from '@/features/account/AccountPart';
import { useTheme } from '@/theme';
import { PersonName, PersonTastes } from './PersonPart';

// data は、すべてのデータの消去で消えるものの言い表し。
type LoadState = { status: 'loading' | 'error' } | { status: 'ready'; people: Person[]; data: string[] };

// 版の番号。リリースの手順（scripts/release.sh）が、ビルドのときに app.json へ書く。
const version = Constants.expoConfig?.version;

// メニュー。自分の名前とログイン、これまでの味わい、ゲストの一覧と、いちばん軽い段に、使い方、器具、お問い合わせ、プライバシーポリシー、ライセンス、版の番号、すべてのデータの消去。
export default function MenuScreen() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  // 読み直しのあいだは、前の内容を出したままにする。
  const load = useCallback(async () => {
    try {
      const [people, beans, brews, presets, session] = await Promise.all([listPeople(), listBeans(), listBrews(), listPresets(), loadTimerSession()]);
      const data = [
        beans.length > 0 && `豆 ${beans.length} 件`, brews.length > 0 && `記録 ${brews.length} 件`, presets.length > 0 && `プリセット ${presets.length} 件`, session !== null && '計測中の状態',
        people.length > 1 && `ゲスト ${people.length - 1} 人`, personOf(people, SELF_ID).name !== '' && '自分の名前',
      ].filter((item) => item !== false);
      setState({ status: 'ready', people, data });
    } catch (cause) {
      console.error('メニューを読み込めませんでした。', cause);
      setState({ status: 'error' });
    }
  }, []);
  usePageLoad(useCallback(() => { void load(); }, [load]));

  const broken = state.status === 'error';
  return (
    <Screen edges={['top', 'left', 'right']} footer={broken && <Button label="もう一度読み込む" onPress={() => { void load(); }} />}>
      {state.status !== 'ready' ? <Blank message={broken ? 'メニューを読み込めませんでした。' : undefined} /> : <Menu people={state.people} data={state.data} reload={load} />}
    </Screen>
  );
}

function Menu({ people, data, reload }: { people: Person[]; data: string[]; reload: () => Promise<void> }) {
  const theme = useTheme();
  const account = useAccount();
  const stacked = useWindowDimensions().fontScale >= theme.layout.stackFontScale;
  const guests = people.filter(({ id }) => id !== SELF_ID);
  const [busy, setBusy] = useState(false);
  // 消去した回数。消去すると名前とログインの欄を作り直し、保存できずに残っている名前を消し、開いた所を閉じる。
  const [clears, setClears] = useState(0);

  // 吹き出しをもう一度すべて出し、タイマーのタブへ移る。味わいを書いている途中なら、抽出の確定へ移る。
  const showTips = () => {
    if (busy) return;
    resetTips();
    router.dismissTo('/');
  };
  // 終えると、隣のタブのページにも読み直させ、スワイプの途中で消えた記録を見せない。
  async function clear() {
    if (busy) return;
    setBusy(true);
    try {
      // 吹き出しの印と器具の答えを先に消す。これらだけが消えても、次の読み込みで決め直すだけで、データは失わない。
      await forgetTips();
      await forgetGear();
      await clearAll();
      await signOut();
      setClears((count) => count + 1);
      notifyImported();
      // ほかの消去がすべて済んでから、初回の案内の画面に戻る。
      askGear();
    } catch (cause) {
      failed('消去できませんでした', 'データはそのままです。もう一度消去してください。', cause);
    } finally {
      setBusy(false);
    }
  }
  const cleared = data.join('、');
  const confirmClear = () => confirm({
    title: 'すべてのデータを消去しますか？',
    message: account === null ? `${cleared}を消去します。元に戻すことはできません。`
      : `この iPhone から${cleared}を消去し、ログアウトします。サーバーの記録は残り、ログインすると戻ります。${account.unsent > 0 ? `まだ送っていない ${account.unsent} 件は戻りません。` : ''}`,
    action: '消去する',
    onConfirm: () => { void clear(); },
  });

  return (
    <View style={{ gap: theme.space.xl }}>
      <AccountPart key={clears} disabled={busy}><PersonName id={SELF_ID} people={people} disabled={busy} reload={reload} /></AccountPart>
      <PersonTastes counts={personOf(people, SELF_ID).counts} />
      {guests.length > 0 && (
        <View style={{ gap: theme.space.sm }}>
          <AppText variant="caption" tone="textMuted" accessibilityRole="header">ゲスト</AppText>
          <View>
            {guests.map((guest) => (
              <ListRow key={guest.id} title={guest.name} trailing={<TasteHistoryMark counts={guest.counts} />}
                accessibilityValue={describeHistory(guest.counts)} onPress={() => router.push({ pathname: '/people/[id]', params: { id: guest.id } })} />
            ))}
          </View>
        </View>
      )}
      {/* いちばん軽い段。2 列に並べ、大きな文字では 1 列に積む。 */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {[
          <TextButton key="tips" label="使い方" accessibilityHint="操作を教える吹き出しを、もう一度出します" onPress={showTips} />,
          <TextButton key="gear" label="器具" onPress={() => router.push('/gear')} />,
          <WebLink key="contact" title="お問い合わせ" path="#contact" />,
          <WebLink key="privacy" title="プライバシーポリシー" path="privacy/" />,
          <TextButton key="licenses" label="ライセンス" onPress={() => router.push('/licenses')} />,
          <View key="version" style={{ minHeight: theme.size.touch, justifyContent: 'center' }}>
            <AppText variant="caption" tone="textMuted" accessibilityLabel={`バージョン ${version}`}>{version}</AppText>
          </View>,
          data.length > 0 && <TextButton key="clear" label="すべてのデータを消去" danger busy={busy} onPress={confirmClear} />,
        ].map((item) => item && <View key={item.key} style={{ width: stacked ? '100%' : '50%' }}>{item}</View>)}
      </View>
    </View>
  );
}
