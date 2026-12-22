import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import SelfNameStorage from 'expo-sqlite/kv-store';
import { AppText, Button, Loading, Screen, ScreenHeader } from '@/components';
import { getBrew, listBeans, listGuestNames } from '@/db';
import type { Bean } from '@/domain/types';
import { RecordDetail } from '@/features/records/RecordDetail';
import { parseRecordId, recordEntry, type RecordEntry } from '@/features/records/model';
import { readSelfName } from '@/features/records/selfName';

type LoadState = { status: 'loading' } | { status: 'ready'; entry: RecordEntry; beans: Bean[]; guestNames: string[]; selfName: string | null } | { status: 'error'; message: string };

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
        const [brew, beans, guestNames, selfName] = await Promise.all([getBrew(parseRecordId(id)), listBeans(), listGuestNames(), readSelfName(SelfNameStorage)]);
        if (!brew) {
          if (active) setState({ status: 'error', message: 'この記録は見つかりません。記録の一覧に戻って確認してください。' });
          return;
        }
        const bean = brew.beanId === null ? null : beans.find((candidate) => candidate.id === brew.beanId);
        if (bean === undefined) throw new Error('抽出に対応する豆が見つかりません。');
        const entry = recordEntry(brew, bean);
        if (active) setState({ status: 'ready', entry, beans, guestNames, selfName });
      } catch (cause) {
        console.error('抽出の記録を読み込めませんでした。', cause);
        if (active) setState({ status: 'error', message: '記録を読み込めませんでした。もう一度読み込むか、記録の一覧から開き直してください。' });
      }
    }
    void load();
    return () => { active = false; };
  }, [id]);

  if (state.status === 'ready') return <RecordDetail entry={state.entry} beans={state.beans} guestNames={state.guestNames} selfName={state.selfName} />;
  return (
    <Screen>
      <ScreenHeader back={{ label: '戻る', onPress: () => router.back() }} />
      {state.status === 'loading' ? <Loading /> : <>
        <AppText tone="danger" accessibilityRole="alert">{state.message}</AppText>
        <Button label="もう一度読み込む" variant="secondary" onPress={onRetry} />
      </>}
    </Screen>
  );
}
