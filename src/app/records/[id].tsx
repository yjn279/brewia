import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Blank, Button, Header, Screen } from '@/components';
import { listBeans, listBrews, listPeople } from '@/db';
import type { Bean, Brew, Person } from '@/domain/types';
import { forgetAdded, isAdded } from '@/features/records/added';
import { RecordDetail } from '@/features/records/RecordDetail';
import { parseRecordId, recordEntry, type RecordEntry } from '@/features/records/model';

type LoadState = { status: 'loading' | 'missing' | 'error' } | { status: 'ready'; entry: RecordEntry; beans: Bean[]; brews: Brew[]; people: Person[] };

export default function RecordScreen() {
  const { id } = useLocalSearchParams<{ id: string | string[] }>();
  const [added] = useState(() => isAdded(Number(id)));
  useEffect(forgetAdded, []);
  const [attempt, setAttempt] = useState(0);
  return <RecordLoader key={`${JSON.stringify(id)}:${attempt}`} id={id} added={added} onRetry={() => setAttempt((value) => value + 1)} />;
}

function RecordLoader({ id, added, onRetry }: { id: string | string[] | undefined; added: boolean; onRetry: () => void }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const brewId = parseRecordId(id);
        const [brews, beans, people] = await Promise.all([listBrews(), listBeans(), listPeople()]);
        const brew = brews.find((candidate) => candidate.id === brewId);
        if (!brew) {
          if (active) setState({ status: 'missing' });
          return;
        }
        const bean = brew.beanId === null ? null : beans.find((candidate) => candidate.id === brew.beanId);
        if (bean === undefined) throw new Error('抽出に対応する豆が見つかりません。');
        const entry = recordEntry(brew, bean);
        if (active) setState({ status: 'ready', entry, beans, brews, people });
      } catch (cause) {
        console.error('抽出の記録を読み込めませんでした。', cause);
        if (active) setState({ status: 'error' });
      }
    }
    void load();
    return () => { active = false; };
  }, [id]);

  if (state.status === 'ready') return <RecordDetail entry={state.entry} beans={state.beans} brews={state.brews} people={state.people} added={added} />;
  const message = { loading: undefined, missing: 'この記録は見つかりません。', error: '記録を読み込めませんでした。' }[state.status];
  return (
    <Screen header={<Header title="記録" onBack={() => router.back()} />} footer={state.status === 'error' && <Button label="もう一度読み込む" onPress={onRetry} />}>
      <Blank message={message} />
    </Screen>
  );
}
