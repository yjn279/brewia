import { useCallback, useState } from 'react';
import { router } from 'expo-router';
import { beanRow, Blank, Button, CellGroup, ListRow, Screen } from '@/components';
import { usePageLoad } from '@/components/TabPager';
import { listBeans, listBrews } from '@/db';
import type { Bean, Brew } from '@/domain/types';
import { BeanListFooter, useBeanFilter } from '@/features/beans/BeanFilter';

type LoadState = { status: 'loading' | 'error' } | { status: 'ready'; beans: Bean[]; brews: Brew[] };

export default function BeansScreen() {
  const [attempt, setAttempt] = useState(0);
  return <BeansList key={attempt} onRetry={() => setAttempt((value) => value + 1)} />;
}

function BeansList({ onRetry }: { onRetry: () => void }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const beans = state.status === 'ready' ? state.beans : [];
  const list = useBeanFilter(beans);

  // 読み直しのあいだは、前の一覧を出したままにする。
  usePageLoad(useCallback(() => {
    let active = true;
    async function load() {
      try {
        const [beans, brews] = await Promise.all([listBeans(), listBrews()]);
        if (active) setState({ status: 'ready', beans, brews });
      } catch (error) {
        console.error('豆の一覧の読み込みに失敗しました', error);
        if (active) setState({ status: 'error' });
      }
    }
    void load();
    return () => { active = false; };
  }, []));

  const footer = {
    loading: null,
    error: <Button label="もう一度読み込む" onPress={onRetry} />,
    ready: <BeanListFooter beans={beans} list={list} onAdd={() => router.push('/beans/new')} />,
  }[state.status];
  return (
    <Screen edges={['top', 'left', 'right']} footer={footer} focus={list.focus}>
      {state.status !== 'ready' ? <Blank message={state.status === 'error' ? '豆を読み込めませんでした。' : undefined} />
        : state.beans.length === 0 ? <Blank icon="beans" />
        : (
          <CellGroup>
            {list.shown.map((bean) => (
              <ListRow key={bean.id} {...beanRow(bean, state.brews)} accessibilityHint="豆の情報を編集します" onPress={() => router.push({ pathname: '/beans/[id]', params: { id: bean.id } })} />
            ))}
          </CellGroup>
        )}
    </Screen>
  );
}
