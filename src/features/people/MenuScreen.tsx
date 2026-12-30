import { useCallback, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { AppText, Blank, Button, CellGroup, ListRow, Screen, TasteHistoryMark, TextButton, WebLink } from '@/components';
import { usePageLoad } from '@/components/TabPager';
import { describeHistory } from '@/components/taste';
import { resetTips } from '@/components/tips';
import { listPeople } from '@/db';
import { personOf, SELF_ID } from '@/domain/people';
import type { Person } from '@/domain/types';
import { AccountPart } from '@/features/account/AccountPart';
import { useTheme } from '@/theme';
import { PersonName, PersonTastes } from './PersonPart';

type LoadState = { status: 'loading' | 'error' } | { status: 'ready'; people: Person[] };

// 版の番号。リリースの手順（scripts/release.sh）が、ビルドのときに app.json へ書く。
const version = Constants.expoConfig?.version;

// メニュー。自分の名前、アカウント、これまでの味わい、ゲストの一覧と、いちばん軽い段に、使い方、お問い合わせ、プライバシーポリシー、ライセンス、版の番号。
export default function MenuScreen() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  // 読み直しのあいだは、前の内容を出したままにする。
  const load = useCallback(async () => {
    try {
      setState({ status: 'ready', people: await listPeople() });
    } catch (cause) {
      console.error('メニューを読み込めませんでした。', cause);
      setState({ status: 'error' });
    }
  }, []);
  usePageLoad(useCallback(() => { void load(); }, [load]));

  const broken = state.status === 'error';
  return (
    <Screen edges={['top', 'left', 'right']} footer={broken && <Button label="もう一度読み込む" onPress={() => { void load(); }} />}>
      {state.status !== 'ready' ? <Blank message={broken ? 'メニューを読み込めませんでした。' : undefined} /> : <Menu people={state.people} reload={load} />}
    </Screen>
  );
}

function Menu({ people, reload }: { people: Person[]; reload: () => Promise<void> }) {
  const theme = useTheme();
  const stacked = useWindowDimensions().fontScale >= theme.layout.stackFontScale;
  const guests = people.filter(({ id }) => id !== SELF_ID);
  // 吹き出しをもう一度すべて出し、タイマーのタブへ移る。味わいを書いている途中なら、抽出の確定へ移る。
  const showTips = () => {
    resetTips();
    router.dismissTo('/');
  };

  return (
    <View style={{ gap: theme.space.xl }}>
      <CellGroup><PersonName id={SELF_ID} people={people} reload={reload} /></CellGroup>
      <AccountPart />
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
          <WebLink key="contact" title="お問い合わせ" path="#contact" />,
          <WebLink key="privacy" title="プライバシーポリシー" path="privacy/" />,
          <TextButton key="licenses" label="ライセンス" onPress={() => router.push('/licenses')} />,
          <View key="version" style={{ minHeight: theme.size.touch, justifyContent: 'center' }}>
            <AppText variant="caption" tone="textMuted" accessibilityLabel={`バージョン ${version}`}>{version}</AppText>
          </View>,
        ].map((item) => <View key={item.key} style={{ width: stacked ? '100%' : '50%' }}>{item}</View>)}
      </View>
    </View>
  );
}
