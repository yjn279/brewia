import { Fragment, memo, useCallback, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { beanRow, Blank, Button, CountryMark, FilterFields, Header, HeaderTip, ListRow, RowFacts, Screen, SelectField, TasteMark, Tip, useListFilter } from '@/components';
import { weightText } from '@/components/conditions';
import { failed } from '@/components/dialog';
import { usePageLoad } from '@/components/TabPager';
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
// タブを押してからページが横に送られ終わるまでの時間より、少し長い時間（ミリ秒）。
const PAGE_SETTLED = 350;

// 一覧の行。記録が多くても、起動してすぐタイマーを使えるように、隣のページにいるあいだは先頭の行だけを描く。
// 残りは、このページに移り、横の動きが止まってから、少しずつ描き足す。
function RecordRows({ entries }: { entries: readonly RecordEntry[] }) {
  const theme = useTheme();
  const [count, setCount] = useState(ROWS);
  const rest = count < entries.length;
  useFocusEffect(useCallback(() => {
    if (!rest) return;
    const timer = setTimeout(() => setCount(count + ROWS), count === ROWS ? PAGE_SETTLED : 0);
    return () => clearTimeout(timer);
  }, [count, rest]));
  return entries.slice(0, count).map((entry, index) => (
    <Fragment key={entry.brew.id}>
      <RecordRow entry={entry} />
      {index === 0 && <Tip id="record" points="up" style={{ marginBottom: theme.space.md }} />}
    </Fragment>
  ));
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
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const { beans, brews, entries } = state.status === 'ready' ? state : { beans: [], brews: [], entries: [] };
  const { filter, change, reset, shown, button, many } = useListFilter({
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
    ready: (
      <>
        <Tip id={entries.length > 0 ? 'addRecord' : null} points="down" />
        <Button label="追加" accessibilityLabel="記録を追加" busy={adding} onPress={() => { finishTip('addRecord'); void add(); }} />
      </>
    ),
  }[state.status];
  return (
    <Screen edges={['top', 'left', 'right']} footer={footer} focus={filter ? { key: 'filter' } : undefined} header={<>
      <Header menu>{button}</Header>
      <HeaderTip id={many ? 'filter' : null} place={0} />
    </>}>
      {state.status !== 'ready' ? <Blank message={state.status === 'error' ? '記録を読み込めませんでした。' : undefined} />
        : state.entries.length === 0 ? <Blank icon="records" />
        : (
          <>
            <FilterFields>
              {filter && (
                <>
                  <SelectField label="豆" empty="すべて" filters value={filter.bean}
                    options={[
                      ...(choices.none ? [{ value: NO_BEAN, title: '豆なし', leading: <CountryMark country={null} /> }] : []),
                      ...choices.beans.map((bean) => ({ value: String(bean.id), ...beanRow(bean, brews) })),
                    ]}
                    onChange={(bean) => change({ ...filter, bean })} />
                  <SelectField label="並び順" empty="新しい順" value={filter.order} options={orderOptions} onChange={(order) => change({ ...filter, order })} />
                </>
              )}
            </FilterFields>
            {shown.length === 0 ? <Blank icon="filter" /> : <RecordRows entries={shown} />}
          </>
        )}
    </Screen>
  );
}
