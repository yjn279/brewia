import type { BeanInput } from '@/domain/types';
import { beanFormChanged, beanFormValues, canSaveBean, parseBeanId, validateBeanForm } from './form';

const minimum = { ...beanFormValues(), name: 'いつもの豆', roaster: '近所のロースター' };
const fullBean: BeanInput = {
  name: '春の豆', roaster: '喫茶ブリュイア', country: 'ethiopia',
  roast: 'medium', process: 'washed', region: 'シダマ', farm: '農園の名前',
  variety: '在来種', priceJpy: 1800, notes: '香りがよい\n次は少し細かく',
};

describe('豆の入力検証', () => {
  it('名前とロースターだけで保存でき、任意項目は未設定になる', () => {
    expect(validateBeanForm(minimum)).toEqual({
      valid: true,
      input: {
        name: 'いつもの豆', roaster: '近所のロースター', country: null,
        roast: null, process: null, region: '', farm: '', variety: '',
        priceJpy: null, notes: '',
      },
    });
  });

  it.each(['', ' ', '\t\n', '　'])('空の名前（%j）を示す', (blank) => {
    expect(validateBeanForm({ ...minimum, name: blank })).toEqual({
      valid: false,
      errors: { name: { text: '未入力', spoken: '名前を入力してください。' } },
    });
  });

  it.each(['', ' ', '\t\n', '　'])('ロースターが空（%j）でも名前だけで保存でき、ロースターは空になる', (blank) => {
    expect(validateBeanForm({ ...minimum, roaster: blank })).toMatchObject({ valid: true, input: { name: 'いつもの豆', roaster: '' } });
  });

  it('名前とロースターの前後の空白を除く', () => {
    const result = validateBeanForm({ ...minimum, name: '　春の豆 ', roaster: ' ロースター\n' });
    expect(result).toMatchObject({ valid: true, input: { name: '春の豆', roaster: 'ロースター' } });
  });

  it.each([
    ['', null], ['　 ', null], ['0', 0], ['1500', 1500],
    [' 1500 ', 1500], ['0010', 10], ['１５００', 1500], ['０', 0],
    [String(Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER],
  ])('価格 %j を %j として保存する', (price, priceJpy) => {
    expect(validateBeanForm({ ...minimum, price })).toMatchObject({ valid: true, input: { priceJpy } });
  });

  it.each(['-1', '+1', '1.5', '1.0', '1,000', '1e3', '0x10', 'Infinity', 'NaN', '千円', '1 2', '１２.５'])('整数でない価格 %j を保存しない', (price) => {
    expect(validateBeanForm({ ...minimum, price })).toEqual({ valid: false, errors: { price: { text: '0 以上の整数', spoken: '価格は 0 以上の整数で入力してください。' } } });
  });

  it.each(['9007199254740993', '9'.repeat(400)])('大きすぎる価格 %j を保存しない', (price) => {
    expect(validateBeanForm({ ...minimum, price })).toEqual({ valid: false, errors: { price: { text: '大きすぎる数', spoken: '価格が大きすぎます。' } } });
  });

  it('名前と価格のエラーを同時に返す', () => {
    const result = validateBeanForm({ ...beanFormValues(), price: '-1' });
    expect(result.valid).toBe(false);
    if (!result.valid) expect(Object.keys(result.errors).sort()).toEqual(['name', 'price']);
  });

  it('すべての項目を編集フォームから保存しても値を保つ', () => {
    const values = beanFormValues(fullBean);
    expect(values.price).toBe('1800');
    expect(validateBeanForm(values)).toEqual({ valid: true, input: fullBean });
  });

  it('選択を解除し、価格を消すと未設定として保存する', () => {
    const values = { ...beanFormValues(fullBean), country: null, roast: null, process: null, price: '' };
    expect(validateBeanForm(values)).toEqual({
      valid: true, input: { ...fullBean, country: null, roast: null, process: null, priceJpy: null },
    });
  });

  it('編集で価格 0 と未入力を区別する', () => {
    expect(beanFormValues({ ...fullBean, priceJpy: 0 }).price).toBe('0');
    expect(beanFormValues({ ...fullBean, priceJpy: null }).price).toBe('');
  });

  it('入力値を変更しない', () => {
    const values = Object.freeze({ ...minimum, name: ' 豆 ', price: '１００' });
    validateBeanForm(values);
    expect(values.name).toBe(' 豆 ');
    expect(values.price).toBe('１００');
  });
});

describe('編集する豆の指定', () => {
  it('正の整数を受け取る', () => {
    expect(parseBeanId('12')).toBe(12);
  });

  it.each([undefined, [], ['1'], ['1', '2'], '', '0', '-1', '1.5', '1e2', '01', '1x', '１２', '9007199254740993'])('不正な指定 %j を拒否する', (value) => {
    expect(() => parseBeanId(value)).toThrow('豆を指定する情報が正しくありません');
  });
});


describe('保存を押せる条件', () => {
  it('名前が入っていれば押せる', () => {
    expect(canSaveBean(minimum)).toBe(true);
    expect(canSaveBean({ ...beanFormValues(), name: 'いつもの豆' })).toBe(true);
  });
  it.each([
    ['新規の空の欄', beanFormValues()],
    ['名前だけ空', { ...minimum, name: '' }],
    ['名前が空白だけ', { ...minimum, name: '　' }],
    ['ロースターだけ入っている', { ...beanFormValues(), roaster: '近所のロースター' }],
    ['価格が整数でない', { ...minimum, price: '1.5' }],
  ])('%s では押せない', (_, values) => {
    expect(canSaveBean(values)).toBe(false);
  });
});

describe('書きかけの変更', () => {
  it('開いたときの値のままなら変更なし', () => {
    expect(beanFormChanged(beanFormValues())).toBe(false);
    expect(beanFormChanged(beanFormValues(fullBean), fullBean)).toBe(false);
  });
  it.each([
    ['name', '春の豆2'], ['roaster', ''], ['country', null], ['roast', 'city'], ['process', null],
    ['region', ''], ['farm', ''], ['variety', ''], ['notes', ''], ['price', '1900'],
  ] as const)('編集で %s を変えると変更あり', (key, value) => {
    expect(beanFormChanged({ ...beanFormValues(fullBean), [key]: value }, fullBean)).toBe(true);
  });
  it('登録で 1 文字でも入れると変更あり、空白だけでも変更あり', () => {
    expect(beanFormChanged({ ...beanFormValues(), name: '豆' })).toBe(true);
    expect(beanFormChanged({ ...beanFormValues(), notes: ' ' })).toBe(true);
  });
  it('書き換えて元の値に戻すと変更なし', () => {
    const edited = { ...beanFormValues(fullBean), price: '1900' };
    expect(beanFormChanged({ ...edited, price: '1800' }, fullBean)).toBe(false);
  });
});
