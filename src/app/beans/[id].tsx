import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { AppText, BackBar, Button, Loading, Screen } from '@/components';
import { getBean } from '@/db';
import type { Bean } from '@/domain/types';
import { BeanScreen } from '@/features/beans/BeanScreen';
import { parseBeanId } from '@/features/beans/form';

type LoadState = { status: 'loading' } | { status: 'ready'; bean: Bean } | { status: 'error'; message: string };

export default function EditBeanScreen() {
  const { id } = useLocalSearchParams<{ id: string | string[] }>();
  const [attempt, setAttempt] = useState(0);
  return <BeanLoader key={`${JSON.stringify(id)}:${attempt}`} id={id} onRetry={() => setAttempt((value) => value + 1)} />;
}

function BeanLoader({ id, onRetry }: { id: string | string[] | undefined; onRetry: () => void }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const bean = await getBean(parseBeanId(id));
        if (active) setState(bean
          ? { status: 'ready', bean }
          : { status: 'error', message: 'この豆は見つかりません。豆の一覧に戻って確認してください。' });
      } catch (error) {
        console.error('豆の読み込みに失敗しました', error);
        if (active) setState({ status: 'error', message: 'もう一度読み込むか、豆の一覧から開き直してください。' });
      }
    }
    void load();
    return () => { active = false; };
  }, [id]);

  if (state.status === 'ready') return <BeanScreen bean={state.bean} />;
  return (
    <Screen>
      <BackBar onBack={() => router.back()} />
      {state.status === 'loading' ? <Loading /> : <>
        <AppText tone="danger" accessibilityRole="alert">豆を読み込めませんでした。{'\n'}{state.message}</AppText>
        <Button label="もう一度読み込む" tone="surface" onPress={onRetry} />
      </>}
    </Screen>
  );
}
