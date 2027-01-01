import { useCallback, useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { AppText, Blank, Button, CellGroup, Header, GearSwitches, ListRow, Screen, Section, TasteHistoryMark, useDrawer, usePageLoad } from '@/components';
import { failed } from '@/components/dialog';
import { loadGear, saveGear, useGear } from '@/components/gear';
import { describeHistory } from '@/components/taste';
import { resetTips } from '@/components/tips';
import { listPeople } from '@/db';
import { personOf, SELF_ID } from '@/domain/people';
import type { Gear, Person } from '@/domain/types';
import { AccountPart } from '@/features/account/AccountPart';
import { SITE_URL } from '@/server';
import { useTheme } from '@/theme';
import { PersonName, PersonTastes } from './PersonPart';

type LoadState = { status: 'loading' | 'error' } | { status: 'ready'; people: Person[] };

// 版の番号。リリースの手順（scripts/release.sh）が、ビルドのときに app.json へ書く。
const version = Constants.expoConfig?.version;

// マイページ。自分、利用するツール、ゲスト、アカウント、サポート、このアプリについてを、見出しで分けた一覧にする。
// タイマーの画面の引き出し（drawer）の中身。左へのスワイプ（指に付く）と「使い方」で閉じる。
export function MyPageScreen({ drawer: { open, show, drag } }: { drawer: ReturnType<typeof useDrawer> }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  // 読み直しのあいだは、前の内容を出したままにする。
  const load = useCallback(() => Promise.all([listPeople(), loadGear()]).then(
    ([people]) => setState({ status: 'ready', people }),
    (cause: unknown) => {
      console.error('マイページを読み込めませんでした。', cause);
      setState({ status: 'error' });
    },
  ), []);
  usePageLoad(useCallback(() => { void load(); }, [load]));
  // 引き出しを開くたびにも読み直す。淹れたあとの味わいが反映される。
  useEffect(() => { if (open) void load(); }, [open, load]);

  const broken = state.status === 'error';
  const close = () => show(false);
  return (
    <Screen entrances={{ left: close, drag }} header={<Header title="マイページ" />} footer={broken && <Button label="もう一度読み込む" onPress={() => { void load(); }} />}>
      {state.status !== 'ready' ? <Blank message={broken ? 'マイページを読み込めませんでした。' : undefined} /> : <MyPage people={state.people} reload={load} close={close} />}
    </Screen>
  );
}

function MyPage({ people, reload, close }: { people: Person[]; reload: () => Promise<void>; close: () => void }) {
  const theme = useTheme();
  const guests = people.filter(({ id }) => id !== SELF_ID);
  const gear = useGear();
  const changeGear = (next: Gear) => { saveGear(next).catch((cause: unknown) => failed('ツールを保存できませんでした', 'もう一度切り替えてください。', cause)); };
  // 吹き出しをもう一度すべて出し、引き出しを閉じてタイマーを見せる。
  const showTips = () => {
    resetTips();
    close();
  };

  return (
    <View style={{ gap: theme.space.xl }}>
      <Section title="自分">
        <View style={{ gap: theme.space.gap }}>
          <CellGroup pad={theme.space.none}><PersonName id={SELF_ID} people={people} reload={reload} /></CellGroup>
          <PersonTastes counts={personOf(people, SELF_ID).counts} />
        </View>
      </Section>
      <Section title="利用するツール"><GearSwitches gear={gear} onChange={changeGear} /></Section>
      {guests.length > 0 && (
        <Section title="ゲスト">
          <CellGroup>
            {guests.map((guest) => (
              <ListRow key={guest.id} title={guest.name} trailing={<TasteHistoryMark counts={guest.counts} />} mark="next"
                accessibilityValue={describeHistory(guest.counts)} onPress={() => router.push({ pathname: '/people/[id]', params: { id: guest.id } })} />
            ))}
          </CellGroup>
        </Section>
      )}
      <Section title="アカウント"><AccountPart /></Section>
      <Section title="サポート">
        <CellGroup>
          <ListRow title="使い方" accessibilityHint="操作を教える吹き出しを、もう一度出します" onPress={showTips} />
          <WebRow title="お問い合わせ" path="#contact" />
        </CellGroup>
      </Section>
      <Section title="このアプリについて">
        <CellGroup>
          <WebRow title="プライバシーポリシー" path="privacy/" />
          <ListRow title="ライセンス" mark="next" onPress={() => router.push('/licenses')} />
          <ListRow title="バージョン" accessibilityLabel={`バージョン ${version}`} trailing={<AppText tone="textMuted">{version}</AppText>} />
        </CellGroup>
      </Section>
    </View>
  );
}

// 公開ページの path を、ブラウザで開く行。
function WebRow({ title, path }: { title: string; path: string }) {
  const open = () => { Linking.openURL(`${SITE_URL}${path}`).catch((cause: unknown) => failed(`${title}を開けませんでした`, 'もう一度押してください。', cause)); };
  return <ListRow title={title} mark="outside" accessibilityHint="ブラウザで開きます" onPress={open} />;
}
