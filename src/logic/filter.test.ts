import type { CountryId, RoastId } from '@/domain/choices';
import { SELF_ID } from '@/domain/people';
import type { Bean } from '@/domain/types';
import { ALL_BEANS, ALL_RECORDS, beanChoices, filterBeans, filterRecords, keepBeanFilter, keepRecordFilter, NO_BEAN, recordChoices } from './filter';

const bean = (id: number, name: string, country: CountryId | null, roast: RoastId | null): Bean => ({
  id, name, country, roast, roaster: '', region: '', farm: '', variety: '', process: null, priceJpy: null, notes: '', createdAt: 0, updatedAt: 0,
});

// 最近淹れた順。
const beans = [
  bean(1, 'モカ', 'ethiopia', 'city'), bean(2, 'サンタ・ロサ', 'colombia', 'light'), bean(3, 'いつもの', null, null),
  bean(4, 'グジ', 'ethiopia', 'light'), bean(5, 'アイス用', 'kenya', 'italian'), bean(6, 'コンガ', 'ethiopia', null),
];
const ids = (items: readonly { id: number }[]) => items.map(({ id }) => id);

describe('豆の選択肢', () => {
  it('国は一覧にあるもの、焙煎度は、選んでいる国の豆にあるものだけ', () => {
    const all = beanChoices(beans, null);
    expect(new Set(all.countries)).toEqual(new Set(['ethiopia', 'colombia', 'kenya']));
    expect(new Set(all.roasts)).toEqual(new Set(['city', 'light', 'italian']));
    const ethiopia = beanChoices(beans, 'ethiopia');
    expect(new Set(ethiopia.countries)).toEqual(new Set(['ethiopia', 'colombia', 'kenya']));
    expect(new Set(ethiopia.roasts)).toEqual(new Set(['city', 'light']));
  });
  it('どの豆も値を持たなければ、選べる値はない', () => {
    expect(beanChoices([beans[2]], null)).toEqual({ countries: [], roasts: [] });
  });
});

describe('豆の絞り込みと並び', () => {
  it('何も選ばなければ、渡された並びのまますべて', () => {
    expect(filterBeans(beans, ALL_BEANS)).toEqual(beans);
  });
  it('国と焙煎度の両方に合う豆だけを残す', () => {
    expect(ids(filterBeans(beans, { ...ALL_BEANS, country: 'ethiopia' }))).toEqual([1, 4, 6]);
    expect(ids(filterBeans(beans, { ...ALL_BEANS, roast: 'light' }))).toEqual([2, 4]);
    expect(ids(filterBeans(beans, { ...ALL_BEANS, country: 'ethiopia', roast: 'light' }))).toEqual([4]);
  });
  it('名前順は五十音の順で、ひらがなとカタカナを混ぜて並べる', () => {
    expect(ids(filterBeans(beans, { ...ALL_BEANS, order: 'name' }))).toEqual([5, 3, 4, 6, 2, 1]);
  });
  it('焙煎度の浅い順は、焙煎度のない豆が最後で、同じ焙煎度は渡された並びのまま', () => {
    expect(ids(filterBeans(beans, { ...ALL_BEANS, order: 'roast' }))).toEqual([2, 4, 1, 5, 3, 6]);
  });
  it('比べて同じ豆どうしは、同じ順位を入れ替える並べ替えの仕組みでも、渡された並びのまま', () => {
    const same = [bean(1, 'モカ', null, 'light'), bean(2, 'モカ', null, 'light'), bean(3, 'アイス用', null, null), bean(4, 'モカ', null, 'light')];
    const sort = Array.prototype.sort;
    const unstable = jest.spyOn(Array.prototype, 'sort').mockImplementation(function (this: unknown[], compare) { return sort.call(this.reverse(), compare); });
    const sorted = (['name', 'roast'] as const).map((order) => filterBeans(same, { ...ALL_BEANS, order }));
    unstable.mockRestore();
    expect(sorted.map(ids)).toEqual([[3, 1, 2, 4], [1, 2, 4, 3]]);
  });
  it('絞り込んでも並びが効き、渡した一覧は変えない', () => {
    expect(ids(filterBeans(beans, { country: 'ethiopia', roast: null, order: 'roast' }))).toEqual([4, 1, 6]);
    expect(ids(beans)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('豆の絞り込みを保つ', () => {
  it('選んだ値が残っていれば、同じものを返す', () => {
    const filter = { country: 'ethiopia', roast: 'light', order: 'name' } as const;
    expect(keepBeanFilter(filter, beans)).toBe(filter);
    expect(keepBeanFilter(ALL_BEANS, [])).toBe(ALL_BEANS);
  });
  it('選んだ国の豆がなくなると国だけ、その国にない焙煎度は焙煎度だけを「すべて」に戻し、並びは残す', () => {
    const left = beans.filter(({ country }) => country !== 'kenya');
    expect(keepBeanFilter({ country: 'kenya', roast: 'light', order: 'name' }, left)).toEqual({ country: null, roast: 'light', order: 'name' });
    expect(keepBeanFilter({ country: 'kenya', roast: 'light', order: 'name' }, beans)).toEqual({ country: 'kenya', roast: null, order: 'name' });
    expect(keepBeanFilter({ country: 'kenya', roast: 'italian', order: 'name' }, left)).toEqual({ country: null, roast: null, order: 'name' });
  });
});

describe('記録の絞り込みと並び', () => {
  const taste = (personId: number, strength: number, bias: number) => ({ personId, taste: { strength, bias }, notes: '' });
  const entry = (id: number, beanId: number | null, ...tastes: ReturnType<typeof taste>[]) => ({ id, brew: { beanId, tastes } });
  // 新しい順。
  const entries = [entry(1, 1), entry(2, null, taste(SELF_ID, 1, -1)), entry(3, 2, taste(SELF_ID, 0, 1)), entry(4, 1, taste(SELF_ID, 0, 0)), entry(5, 1, taste(SELF_ID, -1, 0), taste(2, 0, 0)), entry(6, 2, taste(2, 0, 0))];
  const brews = entries.map(({ brew }) => brew);

  it('選んだ豆の記録だけを、並びのまま残す。豆なしも選べる', () => {
    expect(filterRecords(entries, ALL_RECORDS)).toEqual(entries);
    expect(ids(filterRecords(entries, { ...ALL_RECORDS, bean: '1' }))).toEqual([1, 4, 5]);
    expect(ids(filterRecords(entries, { ...ALL_RECORDS, bean: NO_BEAN }))).toEqual([2]);
    expect(filterRecords(entries, { ...ALL_RECORDS, bean: '3' })).toEqual([]);
  });
  it('古い順は、渡された並びの逆', () => {
    expect(ids(filterRecords(entries, { ...ALL_RECORDS, order: 'oldest' }))).toEqual([6, 5, 4, 3, 2, 1]);
    expect(ids(filterRecords(entries, { bean: '1', order: 'oldest' }))).toEqual([5, 4, 1]);
    expect(ids(entries)).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it('味わいがちょうどいい順は、自分の味わいの外れが小さい順で、同じ外れは新しい順、未記録は最後', () => {
    expect(ids(filterRecords(entries, { ...ALL_RECORDS, order: 'balanced' }))).toEqual([4, 3, 5, 2, 1, 6]);
    expect(ids(filterRecords(entries, { bean: '1', order: 'balanced' }))).toEqual([4, 5, 1]);
  });
  it('選択肢は、記録のある豆と選んでいる豆だけ。豆なしは、その記録があるか選んでいるときだけ', () => {
    const choices = (from: Parameters<typeof recordChoices>[0], value: string | null) => {
      const { beans: found, none } = recordChoices(from, beans, value);
      return [ids(found), none];
    };
    expect(choices(brews, null)).toEqual([[1, 2], true]);
    expect(choices(brews, '4')).toEqual([[1, 2, 4], true]);
    expect(choices([{ beanId: 2 }], null)).toEqual([[2], false]);
    expect(choices([{ beanId: 2 }], NO_BEAN)).toEqual([[2], true]);
  });
  it('選んだ豆は、記録がなくなっても残し、豆が消えると「すべて」に戻す。並びは残す', () => {
    for (const value of [null, NO_BEAN, '3']) {
      const filter = { bean: value, order: 'oldest' } as const;
      expect(keepRecordFilter(filter, beans)).toBe(filter);
    }
    expect(keepRecordFilter({ bean: '7', order: 'oldest' }, beans)).toEqual({ bean: null, order: 'oldest' });
  });
});
