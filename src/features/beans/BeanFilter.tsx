import { Button, CellRow, CountryFlag, ListFooter, SelectField, useListFilter } from '@/components';
import { finishTip } from '@/components/tips';
import type { Bean } from '@/domain/types';
import { ALL_BEANS, beanChoices, filterBeans, keepBeanFilter } from '@/logic/filter';
import { useTheme } from '@/theme';
import { countryOptions, roastOptions } from './BeanForm';

const orderOptions = [{ value: 'name', title: '名前順' }, { value: 'roast', title: '焙煎度の浅い順' }] as const;

// 豆の一覧の絞り込みと並び。
export const useBeanFilter = (beans: readonly Bean[]) => useListFilter({
  items: beans, none: ALL_BEANS, keep: (next) => keepBeanFilter(next, beans), apply: (next) => filterBeans(beans, next),
});

// 豆の一覧の下の帯。「追加」を押すと、絞り込みを元に戻して onAdd を呼ぶ。
export function BeanListFooter({ beans, list: { filter, change, reset, bar }, onAdd }: { beans: readonly Bean[]; list: ReturnType<typeof useBeanFilter>; onAdd: () => void }) {
  const maxScale = useTheme().maxFontScale.button;
  const { countries, roasts } = beanChoices(beans, filter?.country ?? null);
  return (
    <ListFooter {...bar} addTip={beans.length === 0 ? 'addBean' : null}
      add={<Button label="追加" accessibilityLabel="豆を追加" onPress={() => { finishTip('addBean'); reset(); onAdd(); }} />}>
      {filter && (
        <>
          <CellRow>
            <SelectField label="生産国" empty="すべて" filters maxScale={maxScale} value={filter.country} mark={filter.country && <CountryFlag country={filter.country} />}
              options={countryOptions.filter(({ value }) => countries.includes(value))} onChange={(country) => change({ ...filter, country })} />
            {/* 深煎りの色は茶色の面に紛れるので、選んだ焙煎度には色の丸を添えない。 */}
            <SelectField label="焙煎度" empty="すべて" filters maxScale={maxScale} value={filter.roast}
              options={roastOptions.filter(({ value }) => roasts.includes(value))} onChange={(roast) => change({ ...filter, roast })} />
          </CellRow>
          <SelectField label="並び順" empty="最近淹れた順" maxScale={maxScale} value={filter.order} options={orderOptions} onChange={(order) => change({ ...filter, order })} />
        </>
      )}
    </ListFooter>
  );
}
