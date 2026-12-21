import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { AppText, beanMarks, Button, EmptyState, IconButton, ListRow, Loading, Screen, ScreenHeader } from '@/components';
import { usePageLoad } from '@/components/TabPager';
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

  // 読み直しのあいだは、前の一覧を出したままにする。
  usePageLoad(useCallback(() => {
    let active = true;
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
    <Screen edges={['top', 'left', 'right']}>
      <ScreenHeader title="豆" actions={state.status === 'ready' && state.beans.length > 0 && <IconButton icon="add" label="豆を登録" onPress={register} />} />
      {state.status === 'loading' && <Loading />}
      {state.status === 'error' && <>
        <AppText tone="danger" accessibilityRole="alert">豆を読み込めませんでした。もう一度読み込んでください。</AppText>
        <Button label="もう一度読み込む" variant="secondary" onPress={onRetry} />
      </>}
      {state.status === 'ready' && (state.beans.length === 0 ? (
        <EmptyState icon="beans" action={{ label: '豆を登録', onPress: register }} />
      ) : (
        <View>
          {state.beans.map((bean) => (
            <ListRow key={bean.id} title={bean.name} description={bean.roaster} {...beanMarks(bean)} chevron accessibilityHint="豆の情報を編集します" onPress={() => router.push({ pathname: '/beans/[id]', params: { id: bean.id } })} />
          ))}
        </View>
      ))}
    </Screen>
  );
}
