import { ROASTS, type CountryId, type RoastId } from '@/domain/choices';
import type { Bean, Brew } from '@/domain/types';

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
  if (order === null) return found;
  const compare = comparisons[order];
  return found.map((bean, index) => ({ bean, index })).sort((first, second) => compare(first.bean, second.bean) || first.index - second.index).map(({ bean }) => bean);
}

/** 記録の一覧の絞り込み。bean は豆の番号の文字列か NO_BEAN で、null は「すべて」。 */
export type RecordFilter = { bean: string | null };

export const ALL_RECORDS: RecordFilter = { bean: null };

/** 豆なしの記録に絞り込む値。 */
export const NO_BEAN = 'none';

const beanValue = (beanId: number | null) => (beanId === null ? NO_BEAN : String(beanId));

/** 選んでいる豆が消されていれば「すべて」に戻す。記録がなくなっただけなら、そのまま残す。beans はすべての豆。 */
export function keepRecordFilter(filter: RecordFilter, beans: readonly Bean[]): RecordFilter {
  return filter.bean === null || filter.bean === NO_BEAN || beans.some(({ id }) => beanValue(id) === filter.bean) ? filter : ALL_RECORDS;
}

/** 選べる豆。記録のある豆と、選んでいる豆を、beans の並びのままで返す。none は、豆なしを選べるか。 */
export function recordChoices(brews: readonly Pick<Brew, 'beanId'>[], beans: readonly Bean[], { bean }: RecordFilter): { beans: Bean[]; none: boolean } {
  const values = new Set([bean, ...brews.map(({ beanId }) => beanValue(beanId))]);
  return { beans: beans.filter(({ id }) => values.has(beanValue(id))), none: values.has(NO_BEAN) };
}

/** 絞り込んだ記録。並びは変えない。 */
export function filterRecords<Entry extends { brew: Pick<Brew, 'beanId'> }>(entries: readonly Entry[], { bean }: RecordFilter): Entry[] {
  return entries.filter(({ brew }) => bean === null || beanValue(brew.beanId) === bean);
}
