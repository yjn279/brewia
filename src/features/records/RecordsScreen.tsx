import { useCallback, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Blank, Button, Header, IconButton, ListRow, RoastSwatch, RowFacts, Screen, TasteMark } from '@/components';
import { weightText } from '@/components/conditions';
import { failed } from '@/components/dialog';
import { usePageLoad } from '@/components/TabPager';
import { createBrew, listBeans, listBrews, listPresets } from '@/db';
import { SELF_ID, tasteOf } from '@/domain/people';
import { markAdded } from './added';
import { durationText, laterBrew, recordEntries, type RecordEntry } from './model';

type LoadState = { status: 'loading' | 'error' } | { status: 'ready'; entries: RecordEntry[] };

export default function RecordsScreen() {
  const [attempt, setAttempt] = useState(0);
  return <RecordsList key={attempt} onReload={() => setAttempt((value) => value + 1)} />;
}

function RecordsList({ onReload }: { onReload: () => void }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [adding, setAdding] = useState(false);
  const busyRef = useRef(false);

  // タイマーを使わなかった一杯を 1 件保存して、記録の画面を開く。その画面で「確定」しなければ、戻るときに消える。
  async function add() {
    if (busyRef.current) return;
    busyRef.current = true;
    setAdding(true);
    try {
      const [beans, brews, presets] = await Promise.all([listBeans(), listBrews(), listPresets()]);
      const brew = await createBrew(laterBrew(beans, brews, presets, Date.now()));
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
            description={<RowFacts date={date} facts={[weightText(brew.beanWeight), weightText(brew.waterWeight), durationText(brew.durationSec)]} />}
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
