import { useCallback, useRef, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { AppText, Blank, Button, Header, IconButton, ListRow, RoastSwatch, Screen, TasteMark } from '@/components';
import { failed } from '@/components/dialog';
import { usePageLoad } from '@/components/TabPager';
import { useTheme } from '@/theme';
import { createBrew, listBeans, listBrews } from '@/db';
import { SELF_ID, tasteOf } from '@/domain/people';
import { markAdded } from './added';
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
  // 2 行目の数字は列でそろえる。大きな文字では列をそろえず、入る所で折り返す。
  const stacked = fontScale >= theme.layout.stackFontScale;
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [adding, setAdding] = useState(false);
  const busyRef = useRef(false);

  // タイマーを使わなかった一杯を 1 件保存して、記録の画面を開く。その画面で「確定」しなければ、戻るときに消える。
  async function add() {
    if (busyRef.current) return;
    busyRef.current = true;
    setAdding(true);
    try {
      const [beans, brews] = await Promise.all([listBeans(), listBrews()]);
      const brew = await createBrew(laterBrew(beans, brews, Date.now()));
      markAdded(brew.id);
      router.push({ pathname: '/records/[id]', params: { id: brew.id } });
    } catch (cause) {
      failed('記録を追加できませんでした', 'もう一度「追加」を押してください。', cause);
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

  const footer = {
    loading: null,
    error: <Button label="もう一度読み込む" onPress={onReload} />,
    ready: <Button label="追加" accessibilityLabel="記録を追加" busy={adding} onPress={() => { void add(); }} />,
  }[state.status];
  return (
    <Screen edges={['top', 'left', 'right']} footer={footer} header={
      <Header title="記録">
        <IconButton icon="self" label="自分と一緒に飲む人" onPress={() => router.push({ pathname: '/people/[id]', params: { id: SELF_ID } })} />
      </Header>
    }>
      {state.status !== 'ready' ? <Blank message={state.status === 'error' ? '記録を読み込めませんでした。' : undefined} />
        : state.entries.length === 0 ? <Blank icon="records" />
        : state.entries.map(({ brew, bean, date, spoken }) => (
          <ListRow
            key={brew.id}
            title={bean?.name ?? '-'}
            description={
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: stacked ? theme.space.lg : theme.space.none }}>
                {[date, weightText(brew.beanWeight), weightText(brew.waterWeight), durationText(brew.durationSec)].map((fact, index) => (
                  <AppText key={index} variant="caption" tone="textMuted" style={!stacked && { minWidth: index === 0 ? theme.size.date : theme.size.fact }}>{fact}</AppText>
                ))}
              </View>
            }
            leading={bean?.roast ? <RoastSwatch roast={bean.roast} large /> : null}
            trailing={<TasteMark value={tasteOf(brew, SELF_ID)} />}
            accessibilityLabel={spoken}
            accessibilityHint="記録を開きます"
            onPress={() => router.push({ pathname: '/records/[id]', params: { id: brew.id } })}
          />
        ))}
    </Screen>
  );
}
