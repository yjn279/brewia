import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { AppText, Button, EmptyState, ListRow, Screen, ScreenHeader } from '@/components';
import { listBeans } from '@/db';
import type { Bean } from '@/domain/types';

type LoadState = { status: 'loading' | 'error' } | { status: 'ready'; beans: Bean[] };

export default function BeansScreen() {
  const [attempt, setAttempt] = useState(0);
  return <BeansList key={attempt} onRetry={() => setAttempt((value) => value + 1)} />;
}

function BeansList({ onRetry }: { onRetry: () => void }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const register = () => router.push('/beans/new');

  useFocusEffect(useCallback(() => {
    let active = true;
    setState({ status: 'loading' });
    async function load() {
      try {
        const beans = await listBeans();
        if (active) setState({ status: 'ready', beans });
      } catch (error) {
        console.error('豆の一覧の読み込みに失敗しました', error);
        if (active) setState({ status: 'error' });
      }
    }
    void load();
    return () => { active = false; };
  }, []));

  return (
    <Screen edges={['top', 'left', 'right']} contentStyle={state.status === 'ready' && state.beans.length === 0 ? { justifyContent: 'space-between' } : undefined} footer={state.status === 'ready' && state.beans.length > 0 ? <Button label="豆を登録" onPress={register} /> : undefined}>
      <ScreenHeader title="豆" />
      {state.status === 'loading' && <AppText tone="textMuted">読み込み中…</AppText>}
      {state.status === 'error' && <>
        <AppText tone="danger" accessibilityRole="alert">豆を読み込めませんでした。もう一度読み込んでください。</AppText>
        <Button label="もう一度読み込む" variant="secondary" onPress={onRetry} />
      </>}
      {state.status === 'ready' && (state.beans.length === 0 ? (
        <EmptyState title="いつもの豆を登録" description="名前とロースターを入れるだけ。豆ごとに、一杯ずつ記録を残せます。" action={{ label: '豆を登録', onPress: register }} />
      ) : (
        <View>
          {state.beans.map((bean) => (
            <ListRow key={bean.id} title={bean.name} description={bean.roaster} detail="編集" accessibilityHint="豆の情報を編集します" onPress={() => router.push({ pathname: '/beans/[id]', params: { id: bean.id } })} />
          ))}
        </View>
      ))}
    </Screen>
  );
}
