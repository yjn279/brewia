import { useCallback, useState } from 'react';
import { router } from 'expo-router';
import { beanRow, Blank, Button, CellRow, CountryFlag, FilterFields, Header, ListRow, Screen, SelectField, SelfButton, useListFilter } from '@/components';
import { usePageLoad } from '@/components/TabPager';
import { listBeans, listBrews } from '@/db';
import type { Bean, Brew } from '@/domain/types';
import { countryOptions, roastOptions } from '@/features/beans/BeanForm';
import { ALL_BEANS, beanChoices, filterBeans, keepBeanFilter } from '@/logic/filter';

type LoadState = { status: 'loading' | 'error' } | { status: 'ready'; beans: Bean[]; brews: Brew[] };

const orderOptions = [{ value: 'name', title: '名前順' }, { value: 'roast', title: '焙煎度の浅い順' }] as const;

export default function BeansScreen() {
  const [attempt, setAttempt] = useState(0);
  return <BeansList key={attempt} onRetry={() => setAttempt((value) => value + 1)} />;
}

function BeansList({ onRetry }: { onRetry: () => void }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const beans = state.status === 'ready' ? state.beans : [];
  const { filter, change, reset, shown, button } = useListFilter({
    items: beans, none: ALL_BEANS, keep: (next) => keepBeanFilter(next, beans), apply: (next) => filterBeans(beans, next),
  });
  const { countries, roasts } = beanChoices(beans, filter?.country ?? null);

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
    ready: <Button label="追加" accessibilityLabel="豆を追加" onPress={() => { reset(); router.push('/beans/new'); }} />,
  }[state.status];
  return (
    <Screen edges={['top', 'left', 'right']} header={<Header tab="豆">{button}<SelfButton /></Header>} footer={footer} focus={filter ? { key: 'filter' } : undefined}>
      {state.status !== 'ready' ? <Blank message={state.status === 'error' ? '豆を読み込めませんでした。' : undefined} />
        : state.beans.length === 0 ? <Blank icon="beans" />
        : (
          <>
            <FilterFields>
              {filter && (
                <>
                  {(countries.length > 0 || roasts.length > 0) && (
                    <CellRow>
                      {countries.length > 0 && (
                        <SelectField label="生産国" empty="すべて" filters value={filter.country} mark={filter.country && <CountryFlag country={filter.country} />}
                          options={countryOptions.filter(({ value }) => countries.includes(value))} onChange={(country) => change({ ...filter, country })} />
                      )}
                      {/* 深煎りの色は濃い面に紛れるので、選んだ焙煎度には色の丸を添えない。 */}
                      {roasts.length > 0 && (
                        <SelectField label="焙煎度" empty="すべて" filters value={filter.roast}
                          options={roastOptions.filter(({ value }) => roasts.includes(value))} onChange={(roast) => change({ ...filter, roast })} />
                      )}
                    </CellRow>
                  )}
                  <SelectField label="並び順" empty="最近淹れた順" value={filter.order} options={orderOptions} onChange={(order) => change({ ...filter, order })} />
                </>
              )}
            </FilterFields>
            {shown.map((bean) => (
              <ListRow key={bean.id} {...beanRow(bean, state.brews)} accessibilityHint="豆の情報を編集します" onPress={() => router.push({ pathname: '/beans/[id]', params: { id: bean.id } })} />
            ))}
          </>
        )}
    </Screen>
  );
}
