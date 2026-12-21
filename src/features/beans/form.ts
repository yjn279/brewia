import type { BeanInput, InputIssue } from '@/domain/types';

export type BeanFormValues = Omit<BeanInput, 'priceJpy'> & { price: string };
type BeanFormErrors = Partial<Record<'name' | 'roaster' | 'price', InputIssue>>;
type BeanFormResult =
  | { valid: true; input: BeanInput }
  | { valid: false; errors: BeanFormErrors };

export function beanFormValues(bean?: BeanInput): BeanFormValues {
  if (!bean) {
    return {
      name: '', roaster: '', country: null, roast: null, process: null,
      region: '', farm: '', variety: '', notes: '', price: '',
    };
  }
  return {
    name: bean.name, roaster: bean.roaster, country: bean.country,
    roast: bean.roast, process: bean.process, region: bean.region,
    farm: bean.farm, variety: bean.variety, notes: bean.notes,
    price: bean.priceJpy === null ? '' : String(bean.priceJpy),
  };
}

// 書きかけの変更があるか。開いたときの値（登録は空の値）と 1 つでも違えば変更あり。
export function beanFormChanged(values: BeanFormValues, bean?: BeanInput): boolean {
  const initial = beanFormValues(bean);
  return (Object.keys(initial) as (keyof BeanFormValues)[]).some((key) => values[key] !== initial[key]);
}

export function validateBeanForm(values: BeanFormValues): BeanFormResult {
  const errors: BeanFormErrors = {};
  const name = values.name.trim();
  const roaster = values.roaster.trim();
  const price = values.price.trim().replace(/[０-９]/g, (digit) =>
    String(digit.charCodeAt(0) - '０'.charCodeAt(0)));
  if (!name) errors.name = { text: '未入力', spoken: '名前を入力してください。' };
  if (!roaster) errors.roaster = { text: '未入力', spoken: 'ロースターを入力してください。' };
  if (price && !/^[0-9]+$/.test(price)) {
    errors.price = { text: '0 以上の整数', spoken: '価格は 0 以上の整数で入力してください。' };
  } else if (price && !Number.isSafeInteger(Number(price))) {
    errors.price = { text: '大きすぎる数', spoken: '価格が大きすぎます。' };
  }
  if (Object.keys(errors).length > 0) return { valid: false, errors };
  return {
    valid: true,
    input: {
      name, roaster, country: values.country, roast: values.roast,
      process: values.process, region: values.region, farm: values.farm,
      variety: values.variety, notes: values.notes,
      priceJpy: price === '' ? null : Number(price),
    },
  };
}

// 名前とロースターが入っていて、価格が正しいときだけ保存を押せる。
export function canSaveBean(values: BeanFormValues): boolean {
  return validateBeanForm(values).valid;
}

export function parseBeanId(value: string | string[] | undefined): number {
  if (typeof value !== 'string' || !/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error('豆を指定する情報が正しくありません。豆の一覧から開き直してください。');
  }
  return Number(value);
}

