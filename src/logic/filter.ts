import { ROASTS, type CountryId, type RoastId } from '@/domain/choices';
import { SELF_ID, tasteOf } from '@/domain/people';
import type { Bean, Brew } from '@/domain/types';

// 比べた順に並べる。比べて同じものどうしは、元の位置で比べ、渡された並びのままにする。
const sorted = <Item>(items: readonly Item[], compare: (first: Item, second: Item) => number): Item[] =>
  items.map((item, index) => ({ item, index })).sort((first, second) => compare(first.item, second.item) || first.index - second.index).map(({ item }) => item);

/** 豆の一覧の絞り込みと並び。国と焙煎度の null は「すべて」。並びの null は渡された並び（最近淹れた順）のまま。 */
export type BeanFilter = { country: CountryId | null; roast: RoastId | null; order: 'name' | 'roast' | null };

export const ALL_BEANS: BeanFilter = { country: null, roast: null, order: null };

const valuesOf = <Value>(values: readonly (Value | null)[]) => values.filter((value) => value !== null);
const inCountry = (beans: readonly Bean[], country: CountryId | null) => beans.filter((bean) => country === null || bean.country === country);

/** 選べる値。国は一覧にあるもの、焙煎度は、選んでいる国の豆にあるもの。 */
export function beanChoices(beans: readonly Bean[], country: CountryId | null): { countries: CountryId[]; roasts: RoastId[] } {
  return { countries: valuesOf(beans.map((bean) => bean.country)), roasts: valuesOf(inCountry(beans, country).map((bean) => bean.roast)) };
}

/** 選んでいる国と焙煎度のうち、選べる値にないものを「すべて」に戻す。どちらも選べるなら filter をそのまま返す。 */
export function keepBeanFilter(filter: BeanFilter, beans: readonly Bean[]): BeanFilter {
  const kept = <Value>(value: Value | null, values: readonly Value[]) => (value !== null && values.includes(value) ? value : null);
  const country = kept(filter.country, beanChoices(beans, null).countries);
  const roast = kept(filter.roast, beanChoices(beans, country).roasts);
  return country === filter.country && roast === filter.roast ? filter : { ...filter, country, roast };
}

// 焙煎度の浅い順の位置。焙煎度のない豆は最後。
const roastRank = ({ roast }: Bean) => (roast === null ? ROASTS.length : ROASTS.findIndex(({ id }) => id === roast));

const comparisons = {
  name: (first: Bean, second: Bean) => first.name.localeCompare(second.name, 'ja'),
  roast: (first: Bean, second: Bean) => roastRank(first) - roastRank(second),
};

/** 絞り込んで並べた豆。比べて同じ豆どうしは、渡された並びのまま。 */
export function filterBeans(beans: readonly Bean[], { country, roast, order }: BeanFilter): Bean[] {
  const found = inCountry(beans, country).filter((bean) => roast === null || bean.roast === roast);
  return order === null ? found : sorted(found, comparisons[order]);
}

/**
 * 記録の一覧の絞り込みと並び。bean は豆の番号の文字列か NO_BEAN で、null は「すべて」。
 * 並びの oldest は古い順、balanced は自分の味わいがちょうどいい順で、null は渡された並び（新しい順）のまま。
 */
export type RecordFilter = { bean: string | null; order: 'oldest' | 'balanced' | null };

export const ALL_RECORDS: RecordFilter = { bean: null, order: null };

/** 豆なしの記録に絞り込む値。 */
export const NO_BEAN = 'none';

const beanValue = (beanId: number | null) => (beanId === null ? NO_BEAN : String(beanId));

/** 選んでいる豆が消されていれば「すべて」に戻す。記録がなくなっただけなら、そのまま残す。beans はすべての豆。 */
export function keepRecordFilter(filter: RecordFilter, beans: readonly Bean[]): RecordFilter {
  return filter.bean === null || filter.bean === NO_BEAN || beans.some(({ id }) => beanValue(id) === filter.bean) ? filter : { ...filter, bean: null };
}

/** 選べる豆。記録のある豆と、選んでいる豆を、beans の並びのままで返す。none は、豆なしを選べるか。 */
export function recordChoices(brews: readonly Pick<Brew, 'beanId'>[], beans: readonly Bean[], bean: RecordFilter['bean']): { beans: Bean[]; none: boolean } {
  const values = new Set([bean, ...brews.map(({ beanId }) => beanValue(beanId))]);
  return { beans: beans.filter(({ id }) => values.has(beanValue(id))), none: values.has(NO_BEAN) };
}

// 自分の味わいが、どちらもちょうどいい所からどれだけ外れているか。未記録は、いちばん外れた味わい（2）より後ろ。
function offBalance({ brew }: { brew: Pick<Brew, 'tastes'> }): number {
  const taste = tasteOf(brew, SELF_ID);
  return taste === null ? 3 : Math.abs(taste.strength) + Math.abs(taste.bias);
}

/** 絞り込んで並べた記録。同じだけ外れた味わいどうしは、渡された並び（新しい順）のまま。 */
export function filterRecords<Entry extends { brew: Pick<Brew, 'beanId' | 'tastes'> }>(entries: readonly Entry[], { bean, order }: RecordFilter): Entry[] {
  const found = entries.filter(({ brew }) => bean === null || beanValue(brew.beanId) === bean);
  if (order === 'oldest') return found.reverse();
  return order === null ? found : sorted(found, (first, second) => offBalance(first) - offBalance(second));
}
