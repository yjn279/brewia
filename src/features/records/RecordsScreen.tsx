import { Fragment, memo, useCallback, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { beanRow, Blank, Button, CellGroup, CountryMark, Header, HeaderTip, IconButton, ListFooter, ListRow, RowFacts, Screen, SelectField, TasteMark, Tip, useListFilter, usePageLoad } from '@/components';
import { weightText } from '@/components/conditions';
import { failed } from '@/components/dialog';
import { finishTip } from '@/components/tips';
import { createBrew, listBeans, listBrews, listPresets } from '@/db';
import { SELF_ID, tasteOf } from '@/domain/people';
import type { Bean, Brew } from '@/domain/types';
import { useTheme } from '@/theme';
import { ALL_RECORDS, filterRecords, keepRecordFilter, NO_BEAN, recordChoices } from '@/logic/filter';
import { markAdded } from './added';
import { durationText, laterBrew, recordEntries, type RecordEntry } from './model';

type LoadState = { status: 'loading' | 'error' } | { status: 'ready'; beans: Bean[]; brews: Brew[]; entries: RecordEntry[] };

const orderOptions = [{ value: 'oldest', title: '古い順' }, { value: 'balanced', title: '味わいがちょうどいい順' }] as const;

export default function RecordsScreen() {
  const [attempt, setAttempt] = useState(0);
  return <RecordsList key={attempt} onReload={() => setAttempt((value) => value + 1)} />;
}

// 1 度に描く行の数。画面の下端より先まで埋まる。増やすほど、描き足すたびに画面の動きが長く止まる。
const ROWS = 20;
// 画面がすべって入り終わるまでの時間より、少し長い時間（ミリ秒）。
const SCREEN_SETTLED = 350;

// 一覧の行を並べたまとまりの面。記録が多くても画面がすぐ開くように、先に先頭の行だけを描く。
// 残りは、画面の動きが止まってから、少しずつ描き足す。
function RecordRows({ entries }: { entries: readonly RecordEntry[] }) {
  const theme = useTheme();
  const [count, setCount] = useState(ROWS);
  const rest = count < entries.length;
  useFocusEffect(useCallback(() => {
    if (!rest) return;
    const timer = setTimeout(() => setCount(count + ROWS), count === ROWS ? SCREEN_SETTLED : 0);
    return () => clearTimeout(timer);
  }, [count, rest]));
  return (
    <CellGroup>
      {entries.slice(0, count).map((entry, index) => (
        <Fragment key={entry.brew.id}>
          <RecordRow entry={entry} />
          {index === 0 && <Tip id="record" points="up" style={{ marginBottom: theme.space.sm }} />}
        </Fragment>
      ))}
    </CellGroup>
  );
}

const RecordRow = memo(function RecordRow({ entry: { brew, bean, date, spoken } }: { entry: RecordEntry }) {
  return (
    <ListRow
      title={bean?.name ?? '-'}
      description={<RowFacts date={date} facts={[weightText(brew.beanWeight), weightText(brew.waterWeight), durationText(brew.durationSec)]} />}
      leading={<CountryMark country={bean?.country ?? null} />}
      trailing={<TasteMark value={tasteOf(brew, SELF_ID)} />}
      accessibilityLabel={spoken}
      accessibilityHint="記録を開きます"
      onPress={() => { finishTip('record'); router.push({ pathname: '/records/[id]', params: { id: brew.id } }); }}
    />
  );
});

function RecordsList({ onReload }: { onReload: () => void }) {
  const maxScale = useTheme().maxFontScale.button;
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const { beans, brews, entries } = state.status === 'ready' ? state : { beans: [], brews: [], entries: [] };
  const { filter, change, reset, shown, focus, bar } = useListFilter({
    items: entries, none: ALL_RECORDS, keep: (next) => keepRecordFilter(next, beans), apply: (next) => filterRecords(entries, next),
  });
  const choices = recordChoices(brews, beans, filter?.bean ?? null);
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
      reset();
      router.push({ pathname: '/records/[id]', params: { id: brew.id } });
    } catch (cause) {
      failed('記録を追加できませんでした', '右上の「＋」をもう一度押してください。', cause);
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
        if (active) setState({ status: 'ready', beans, brews, entries });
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
    ready: entries.length > 0 && (
      <ListFooter {...bar}>
        {filter && (
          <>
            <SelectField label="豆" empty="すべて" filters maxScale={maxScale} value={filter.bean}
              options={[
                ...(choices.none ? [{ value: NO_BEAN, title: '豆なし', leading: <CountryMark country={null} /> }] : []),
                ...choices.beans.map((bean) => ({ value: String(bean.id), ...beanRow(bean, brews) })),
              ]}
              onChange={(bean) => change({ ...filter, bean })} />
            <SelectField label="並び順" empty="新しい順" maxScale={maxScale} value={filter.order} options={orderOptions} onChange={(order) => change({ ...filter, order })} />
          </>
        )}
      </ListFooter>
    ),
  }[state.status];
  return (
    <Screen footer={footer} footerThrough focus={focus} header={<>
      <Header title="記録" busy={adding} onBack={() => router.back()}>
        {state.status === 'ready' && <IconButton icon="increase" label="記録を追加" busy={adding} onPress={() => { finishTip('addRecord'); void add(); }} />}
      </Header>
      <HeaderTip id={state.status === 'ready' ? 'addRecord' : null} icons={1} />
    </>}>
      {state.status !== 'ready' ? <Blank message={state.status === 'error' ? '記録を読み込めませんでした。' : undefined} />
        : state.entries.length === 0 ? <Blank icon="records" />
        : shown.length === 0 ? <Blank icon="filter" />
        : <RecordRows entries={shown} />}
    </Screen>
  );
}
