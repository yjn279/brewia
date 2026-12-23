import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import SelfNameStorage from 'expo-sqlite/kv-store';
import { AppText, Button, EmptyState, Loading, Screen, ScreenTitle, TasteGlyph } from '@/components';
import { usePageLoad } from '@/components/TabPager';
import { useTheme } from '@/theme';
import { clearAll, createBrew, listBeans, listBrews, loadTimerSession } from '@/db';
import { durationText, laterBrew, recordEntries, type RecordEntry } from './model';
import { writeSelfName } from './selfName';

// 一覧の重さの文字。未入力は「-」。
const weightText = (grams: number | null) => (grams === null ? '-' : `${grams} g`);

// beanCount は豆の数、running は計測中の状態があるか。すべてのデータの消去で使う。
type LoadState = { status: 'loading' | 'error' } | { status: 'ready'; entries: RecordEntry[]; beanCount: number; running: boolean };

export default function RecordsScreen() {
  const [attempt, setAttempt] = useState(0);
  return <RecordsList key={attempt} onReload={() => setAttempt((value) => value + 1)} />;
}

function RecordsList({ onReload }: { onReload: () => void }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  // 大きな文字では、豆の名前と日時を縦に積む。
  const stacked = fontScale >= theme.layout.stackFontScale;
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [operation, setOperation] = useState<'add' | 'clear' | null>(null);
  const busyRef = useRef(false);

  // タイマーを使わなかった一杯を、その場で 1 件保存して記録の画面を開く。
  async function add() {
    if (busyRef.current) return;
    busyRef.current = true;
    setOperation('add');
    try {
      const [beans, brews] = await Promise.all([listBeans(), listBrews()]);
      const brew = await createBrew(laterBrew(beans, brews, Date.now()));
      router.push({ pathname: '/records/[id]', params: { id: brew.id } });
    } catch (cause) {
      console.error('記録を追加できませんでした。', cause);
      Alert.alert('記録を追加できませんでした', 'もう一度「追加」を押してください。', [{ text: '閉じる' }], { userInterfaceStyle: theme.scheme });
    } finally {
      busyRef.current = false;
      setOperation(null);
    }
  }

  // 豆・記録・計測中の状態をすべて消し、そのあとで自分の名前を消して、一覧を読み直す。
  // 名前だけ消せなかったときは、そのことを知らせる。名前は残っても、次の消去か名前を空にして決めると消える。
  async function clear() {
    if (busyRef.current) return;
    busyRef.current = true;
    setOperation('clear');
    try {
      await clearAll();
    } catch (cause) {
      console.error('すべてのデータを消去できませんでした。', cause);
      Alert.alert('消去できませんでした', 'データはそのままです。もう一度消去してください。', [{ text: '閉じる' }], { userInterfaceStyle: theme.scheme });
      busyRef.current = false;
      setOperation(null);
      return;
    }
    try {
      await writeSelfName(SelfNameStorage, '');
    } catch (cause) {
      console.error('自分の名前を消去できませんでした。', cause);
      Alert.alert('名前を消去できませんでした', '豆と記録は消えています。自分の名前は、記録の画面で空にして決めると消えます。', [{ text: '閉じる' }], { userInterfaceStyle: theme.scheme });
    }
    onReload();
  }

  function confirmClear(beanCount: number, brewCount: number, running: boolean) {
    const targets = [beanCount > 0 && `豆 ${beanCount} 件`, brewCount > 0 && `記録 ${brewCount} 件`, running && '計測中の状態'].filter(Boolean).join('、');
    Alert.alert('すべてのデータを消去しますか？', `${targets}を消去します。元に戻すことはできません。`, [
      { text: 'キャンセル', style: 'cancel' },
      { text: '消去する', style: 'destructive', onPress: () => { void clear(); } },
    ], { userInterfaceStyle: theme.scheme });
  }

  // 読み直しのあいだは、前の一覧を出したままにする。
  usePageLoad(useCallback(() => {
    let active = true;
    async function load() {
      try {
        const [brews, beans, session] = await Promise.all([listBrews(), listBeans(), loadTimerSession()]);
        const entries = recordEntries(brews, beans);
        if (active) setState({ status: 'ready', entries, beanCount: beans.length, running: session !== null });
      } catch (cause) {
        console.error('記録の一覧を読み込めませんでした。', cause);
        if (active) setState({ status: 'error' });
      }
    }
    void load();
    return () => { active = false; };
  }, []));

  return (
    <Screen edges={['top', 'left', 'right']} footer={state.status === 'ready' && <Button label="追加" accessibilityLabel="記録を追加" busy={operation === 'add'} disabled={operation === 'clear'} onPress={() => { void add(); }} />}>
      <ScreenTitle title="記録" />
      {state.status === 'loading' && <Loading />}
      {state.status === 'error' && <>
        <AppText tone="danger" accessibilityRole="alert">記録を読み込めませんでした。もう一度読み込んでください。</AppText>
        <Button label="もう一度読み込む" tone="surface" onPress={onReload} />
      </>}
      {state.status === 'ready' && (state.entries.length === 0 ? (
        <EmptyState icon="records" />
      ) : (
        <View>
          {state.entries.map(({ brew, bean, date, spoken }) => (
            <Pressable
              key={brew.id}
              accessibilityRole="button"
              accessibilityLanguage="ja-JP"
              accessibilityLabel={spoken}
              accessibilityHint="記録を開きます"
              onPress={() => router.push({ pathname: '/records/[id]', params: { id: brew.id } })}
              style={({ pressed }) => ({
                flexDirection: 'row', alignItems: 'center', minHeight: theme.size.row, paddingVertical: theme.space.sm,
                opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
              })}
            >
              <View style={{ width: theme.size.glyphColumn, alignItems: 'flex-start' }}><TasteGlyph value={brew.taste} /></View>
              <View style={{ flex: 1, gap: theme.space.hair }}>
                <View style={{ flexDirection: stacked ? 'column' : 'row', alignItems: stacked ? 'flex-start' : 'center', columnGap: theme.space.sm }}>
                  <AppText variant="label" oneLine name style={{ flex: stacked ? undefined : 1 }}>{bean?.name ?? '-'}</AppText>
                  <AppText variant="caption" tone="textMuted">{date}</AppText>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: stacked ? theme.space.lg : theme.space.none }}>
                  {[weightText(brew.beanWeight), weightText(brew.waterWeight), durationText(brew.durationSec)].map((fact, index) => (
                    <AppText key={index} variant="caption" tone="textMuted" style={{ minWidth: theme.size.fact }}>{fact}</AppText>
                  ))}
                </View>
              </View>
            </Pressable>
          ))}
        </View>
      ))}
      {state.status === 'ready' && (state.entries.length > 0 || state.beanCount > 0 || state.running) && (
        <Button label="すべてのデータを消去" tone="danger" size="small" busy={operation === 'clear'} disabled={operation === 'add'}
          accessibilityHint="豆・記録・計測中の状態をすべて消します"
          onPress={() => confirmClear(state.beanCount, state.entries.length, state.running)} />
      )}
    </Screen>
  );
}
