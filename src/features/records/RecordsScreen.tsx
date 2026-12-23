import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { AppText, Button, EmptyState, IconButton, Loading, Screen, ScreenTitle, TasteMark } from '@/components';
import { usePageLoad } from '@/components/TabPager';
import { useTheme } from '@/theme';
import { createBrew, listBeans, listBrews } from '@/db';
import { SELF_ID, tasteOf } from '@/domain/people';
import { durationText, laterBrew, recordEntries, type RecordEntry } from './model';

// 一覧の重さの文字。未入力は「-」。
const weightText = (grams: number | null) => (grams === null ? '-' : `${grams} g`);

type LoadState = { status: 'loading' | 'error' } | { status: 'ready'; entries: RecordEntry[] };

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
  const [adding, setAdding] = useState(false);
  const busyRef = useRef(false);

  // タイマーを使わなかった一杯を、その場で 1 件保存して記録の画面を開く。
  async function add() {
    if (busyRef.current) return;
    busyRef.current = true;
    setAdding(true);
    try {
      const [beans, brews] = await Promise.all([listBeans(), listBrews()]);
      const brew = await createBrew(laterBrew(beans, brews, Date.now()));
      router.push({ pathname: '/records/[id]', params: { id: brew.id } });
    } catch (cause) {
      console.error('記録を追加できませんでした。', cause);
      Alert.alert('記録を追加できませんでした', 'もう一度「追加」を押してください。', [{ text: '閉じる' }], { userInterfaceStyle: theme.scheme });
    } finally {
      busyRef.current = false;
      setAdding(false);
    }
  }

  // 読み直しのあいだは、前の一覧を出したままにする。
  usePageLoad(useCallback(() => {
    let active = true;
    async function load() {
      try {
        const [brews, beans] = await Promise.all([listBrews(), listBeans()]);
        const entries = recordEntries(brews, beans);
        if (active) setState({ status: 'ready', entries });
      } catch (cause) {
        console.error('記録の一覧を読み込めませんでした。', cause);
        if (active) setState({ status: 'error' });
      }
    }
    void load();
    return () => { active = false; };
  }, []));

  return (
    <Screen edges={['top', 'left', 'right']} footer={state.status === 'ready' && <Button label="追加" accessibilityLabel="記録を追加" busy={adding} onPress={() => { void add(); }} />}>
      <ScreenTitle title="記録" action={<IconButton icon="self" label="自分と一緒に飲む人" onPress={() => router.push({ pathname: '/people/[id]', params: { id: SELF_ID } })} />} />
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
              <View style={{ width: theme.size.glyphColumn, alignItems: 'flex-start' }}><TasteMark value={tasteOf(brew, SELF_ID)} /></View>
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
    </Screen>
  );
}
