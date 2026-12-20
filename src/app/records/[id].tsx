import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Screen, ScreenHeader } from '@/components';
import { getBean, getBrew } from '@/db';
import { RecordDetail } from '@/features/records/RecordDetail';
import { parseRecordId, recordEntry, type RecordEntry } from '@/features/records/model';

type LoadState = { status: 'loading' } | { status: 'ready'; entry: RecordEntry } | { status: 'error'; message: string };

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
        const brew = await getBrew(parseRecordId(id));
        if (!brew) {
          if (active) setState({ status: 'error', message: 'この記録は見つかりません。記録の一覧に戻って確認してください。' });
          return;
        }
        const bean = await getBean(brew.beanId);
        if (!bean) throw new Error('抽出に対応する豆が見つかりません。');
        const entry = recordEntry(brew, bean);
        if (active) setState({ status: 'ready', entry });
      } catch (cause) {
        console.error('抽出の記録を読み込めませんでした。', cause);
        if (active) setState({ status: 'error', message: '記録を読み込めませんでした。もう一度読み込むか、記録の一覧から開き直してください。' });
      }
    }
    void load();
    return () => { active = false; };
  }, [id]);

  if (state.status === 'ready') return <RecordDetail initial={state.entry} />;
  return (
    <Screen>
      <ScreenHeader title="抽出の記録" back={{ text: '記録', label: '記録の一覧に戻る', onPress: () => router.dismissTo('/(tabs)/records') }} />
      {state.status === 'loading' ? <AppText tone="textMuted">読み込み中…</AppText> : <>
        <AppText tone="danger" accessibilityRole="alert">{state.message}</AppText>
        <Button label="もう一度読み込む" variant="secondary" onPress={onRetry} />
      </>}
    </Screen>
  );
}
