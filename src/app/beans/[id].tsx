import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Blank, Button, Header, Screen } from '@/components';
import { getBean } from '@/db';
import type { Bean } from '@/domain/types';
import { BeanScreen } from '@/features/beans/BeanScreen';
import { parseBeanId } from '@/features/beans/form';

type LoadState = { status: 'loading' | 'missing' | 'error' } | { status: 'ready'; bean: Bean };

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
        if (active) setState(bean ? { status: 'ready', bean } : { status: 'missing' });
      } catch (error) {
        console.error('豆の読み込みに失敗しました', error);
        if (active) setState({ status: 'error' });
      }
    }
    void load();
    return () => { active = false; };
  }, [id]);

  if (state.status === 'ready') return <BeanScreen bean={state.bean} />;
  const message = { loading: undefined, missing: 'この豆は見つかりません。', error: '豆を読み込めませんでした。' }[state.status];
  return (
    <Screen header={<Header title="豆" onBack={() => router.back()} />} footer={state.status === 'error' && <Button label="もう一度読み込む" onPress={onRetry} />}>
      <Blank message={message} />
    </Screen>
  );
}
