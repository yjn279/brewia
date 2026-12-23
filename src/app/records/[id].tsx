import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { AppText, BackBar, Button, Loading, Screen } from '@/components';
import { listBeans, listBrews, listPeople } from '@/db';
import type { Bean, Brew, Person } from '@/domain/types';
import { RecordDetail } from '@/features/records/RecordDetail';
import { parseRecordId, recordEntry, type RecordEntry } from '@/features/records/model';

type LoadState = { status: 'loading' } | { status: 'ready'; entry: RecordEntry; beans: Bean[]; brews: Brew[]; people: Person[] } | { status: 'error'; message: string };

export default function RecordScreen() {
  const { id } = useLocalSearchParams<{ id: string | string[] }>();
  const [attempt, setAttempt] = useState(0);
  return <RecordLoader key={`${JSON.stringify(id)}:${attempt}`} id={id} onRetry={() => setAttempt((value) => value + 1)} />;
}

function RecordLoader({ id, onRetry }: { id: string | string[] | undefined; onRetry: () => void }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const brewId = parseRecordId(id);
        const [brews, beans, people] = await Promise.all([listBrews(), listBeans(), listPeople()]);
        const brew = brews.find((candidate) => candidate.id === brewId);
        if (!brew) {
          if (active) setState({ status: 'error', message: 'この記録は見つかりません。記録の一覧に戻って確認してください。' });
          return;
        }
        const bean = brew.beanId === null ? null : beans.find((candidate) => candidate.id === brew.beanId);
        if (bean === undefined) throw new Error('抽出に対応する豆が見つかりません。');
        const entry = recordEntry(brew, bean);
        if (active) setState({ status: 'ready', entry, beans, brews, people });
      } catch (cause) {
        console.error('抽出の記録を読み込めませんでした。', cause);
        if (active) setState({ status: 'error', message: '記録を読み込めませんでした。もう一度読み込むか、記録の一覧から開き直してください。' });
      }
    }
    void load();
    return () => { active = false; };
  }, [id]);

  if (state.status === 'ready') return <RecordDetail entry={state.entry} beans={state.beans} brews={state.brews} people={state.people} />;
  return (
    <Screen>
      <BackBar onBack={() => router.back()} />
      {state.status === 'loading' ? <Loading /> : <>
        <AppText tone="danger" accessibilityRole="alert">{state.message}</AppText>
        <Button label="もう一度読み込む" tone="surface" onPress={onRetry} />
      </>}
    </Screen>
  );
}
