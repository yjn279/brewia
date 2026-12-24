import type { BeanInput, InputIssue } from '@/domain/types';
import type { LabelBean } from '@/logic/label';

export type BeanFormValues = Omit<BeanInput, 'priceJpy'> & { price: string };
type BeanFormErrors = Partial<Record<'name' | 'price', InputIssue>>;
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

// 豆の書きかけ。fromPhoto は、写真から入ったまま、自分では書き換えていない欄。
export type BeanDraft = { values: BeanFormValues; fromPhoto: readonly (keyof LabelBean)[] };

// 袋を見分ける欄。
const identity: readonly (keyof LabelBean)[] = ['name', 'roaster'];
// 同じ名前か。会社の種類・空白・記号・大文字と小文字の違いと、片方がもう片方を含むこと（「月見珈琲」と「株式会社月見珈琲」）は、違いとみなさない。
function isSameName(first: string, second: string): boolean {
  const [a, b] = [first, second].map((name) => name.normalize('NFKC').toLowerCase().replace(/株式会社|有限会社|合同会社|[^a-z0-9ぁ-んァ-ヶー一-龠]/g, ''));
  return a.includes(b) || b.includes(a);
}

// 写真から読んだ内容を、空の欄と、前の写真から入ったままの欄に入れる。自分で書いた内容は変えない。1 つも入らなければ null。
// 続けて読んだ写真は、同じ袋の表と裏や、袋と豆とみなして足し合わせる。名前かロースターが前の写真と違えば別の袋なので、前の写真から入ったままの欄を空に戻してから入れる。
export function fillFromPhoto({ values, fromPhoto }: BeanDraft, read: LabelBean): BeanDraft | null {
  const another = identity.some((key) => fromPhoto.includes(key) && read[key] !== undefined && !isSameName(values[key] ?? '', read[key]));
  const filled = (Object.keys(read) as (keyof LabelBean)[])
    .filter((key) => !values[key]?.trim() || (fromPhoto.includes(key) && (another || !identity.includes(key))));
  if (filled.length === 0) return null;
  const empty = beanFormValues();
  const cleared = another ? fromPhoto : [];
  return {
    values: { ...values, ...Object.fromEntries([...cleared.map((key) => [key, empty[key]]), ...filled.map((key) => [key, read[key]])]) },
    fromPhoto: [...fromPhoto.filter((key) => !cleared.includes(key) && !filled.includes(key)), ...filled],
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

// 名前が入っていて、価格が正しいときだけ保存を押せる。ロースターは空でもよい。
export function canSaveBean(values: BeanFormValues): boolean {
  return validateBeanForm(values).valid;
}

export function parseBeanId(value: string | string[] | undefined): number {
  if (typeof value !== 'string' || !/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error('豆を指定する情報が正しくありません。豆の一覧から開き直してください。');
  }
  return Number(value);
}

