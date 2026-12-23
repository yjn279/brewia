import { EMPTY_CONDITIONS } from '@/logic/defaults';
import type { Pour } from '@/domain/types';
import type { PourField } from '@/logic/pours';
import { conditionsForm, pourForms, spokenPour, validateConditions, validatePours, type PourForm } from './conditions';

const empty = () => conditionsForm(EMPTY_CONDITIONS);
const filled = { beanWeight: 15, waterWeight: 250, grind: null, waterTemp: null };

describe('抽出条件の入力', () => {
  it('すべて空欄でも条件になり、未入力は null で残る', () => {
    expect(empty()).toEqual({ beanWeight: '', waterWeight: '', grind: '', waterTemp: '' });
    expect(validateConditions(empty())).toEqual({ valid: true, conditions: EMPTY_CONDITIONS });
  });
  it('入力した値はそのまま条件になる', () => {
    expect(validateConditions(conditionsForm(filled))).toEqual({ valid: true, conditions: filled });
  });
  it('小数・全角数字を読み、挽き目 0 を未入力と区別する', () => {
    expect(validateConditions({ ...empty(), beanWeight: ' １５．５ ', grind: '0', waterTemp: '９２' })).toEqual({
      valid: true, conditions: { beanWeight: 15.5, waterWeight: null, grind: 0, waterTemp: 92 },
    });
  });
  it.each(['0', '-1', 'NaN', 'Infinity', '1e3', '0x10', '1,000', '1.2.3', '9'.repeat(400)])('豆量と湯量の誤った入力を拒否する: %s', (value) => {
    expect(validateConditions({ ...empty(), beanWeight: value, waterWeight: value })).toMatchObject({ valid: false, errors: {
      beanWeight: { text: '0 より大きい数', spoken: '豆量は 0 より大きい数で入力してください。' },
      waterWeight: { text: '0 より大きい数', spoken: '湯量は 0 より大きい数で入力してください。' },
    } });
  });
  it.each(['-1', 'NaN', 'abc'])('挽き目の誤った入力を拒否する: %s', (grind) => {
    expect(validateConditions({ ...empty(), grind })).toMatchObject({ valid: false, errors: { grind: { text: '0 以上の数', spoken: '挽き目は 0 以上の数で入力してください。' } } });
  });
  it.each(['0', '100.1', 'NaN'])('湯温の範囲を検証する: %s', (waterTemp) => {
    expect(validateConditions({ ...empty(), waterTemp })).toMatchObject({ valid: false, errors: { waterTemp: { text: '1〜100 ℃', spoken: '湯温は 1〜100 ℃ で入力してください。' } } });
  });
});

describe('投目の欄の入力', () => {
  const pours: Pour[] = [{ start: 0, end: 20, water: 50 }, { start: 30, end: null, water: null }];
  const forms = pourForms(pours);
  const at = (index: number, change: Partial<PourForm>) => forms.map((form, position) => (position === index ? { ...form, ...change } : form));
  it('欄は投目の順で、時刻は「分:秒」、未記録の注ぎ終わりと未入力の累計湯量は空欄', () => {
    expect(forms).toEqual([{ start: '0:00', end: '0:20', water: '50' }, { start: '0:30', end: '', water: '' }]);
  });
  it('投目の読み上げは「m:ss から m:ss」、注ぎ終わりが未記録なら「m:ss から」、累計湯量があれば足す', () => {
    expect(pourForms([{ start: 0, end: 20, water: null }, { start: 65, end: null, water: null }, { start: 30, end: 90, water: 150.5 }]).map(spokenPour))
      .toEqual(['0:00 から 0:20', '1:05 から', '0:30 から 1:30、累計 150.5 g']);
  });
  it('書き換えなければ元の並びに戻り、累計湯量は全角も読む', () => {
    expect(validatePours(forms, 250)).toEqual({ valid: true, pours });
    expect(validatePours(at(0, { water: '５０' }), 250)).toEqual({ valid: true, pours });
  });
  it('時刻と累計湯量を書き換えた並びにし、注ぎ終わりと累計湯量の空欄は未記録', () => {
    expect(validatePours(at(1, { start: '1:05', end: '1:30', water: '250' }), 250)).toEqual({
      valid: true, pours: [{ start: 0, end: 20, water: 50 }, { start: 65, end: 90, water: 250 }],
    });
    expect(validatePours(at(0, { end: '', water: ' ' }), 250)).toEqual({
      valid: true, pours: [{ start: 0, end: null, water: null }, { start: 30, end: null, water: null }],
    });
    expect(validatePours(at(1, { water: '300' }), null)).toMatchObject({ valid: true });
  });
  it.each<[string, PourForm[], number | null, number, PourField, string, string]>([
    ['注ぎ始めが空欄', at(1, { start: '' }), 250, 1, 'start', '未入力', '2 投目の注ぎ始めの時刻を入力してください。'],
    ['注ぎ始めの秒が 60 以上', at(1, { start: '0:75' }), 250, 1, 'start', '秒は 59 まで', '2 投目の注ぎ始めの時刻は、秒を 59 までの「分:秒」で入力してください。'],
    ['注ぎ終わりの秒が 60 以上', at(0, { end: '1:60' }), 250, 0, 'end', '秒は 59 まで', '1 投目の注ぎ終わりの時刻は、秒を 59 までの「分:秒」で入力してください。'],
    ['注ぎ終わりが注ぎ始めより前', at(0, { end: '0:00', start: '0:10' }), 250, 0, 'end', '注ぎ終わりの誤り', '1 投目の注ぎ終わりは、注ぎ始め以降の整数の秒にしてください。'],
    ['注ぎ始めが前の投目の注ぎ終わりより前', at(1, { start: '0:15' }), 250, 1, 'start', '前の投目より前', '2 投目の注ぎ始めを、前の投目の注ぎ終わり以降にしてください。'],
    ['累計湯量が 0 以下', at(0, { water: '0' }), 250, 0, 'water', '0 より大きい数', '1 投目の累計湯量は 0 より大きい数で入力してください。'],
    ['累計湯量が数でない', at(1, { water: 'abc' }), 250, 1, 'water', '0 より大きい数', '2 投目の累計湯量は 0 より大きい数で入力してください。'],
    ['累計湯量が前の投目より少ない', at(1, { water: '40' }), 250, 1, 'water', '前の投目以上', '2 投目の累計湯量を、前の投目の累計湯量以上にしてください。'],
    ['累計湯量が湯量より多い', at(1, { water: '260' }), 250, 1, 'water', '湯量以下', '2 投目の累計湯量を、湯量以下にしてください。'],
  ])('%sなら、その投目のその数字の誤りになる', (_, input, waterWeight, index, field, text, spoken) => {
    expect(validatePours(input, waterWeight)).toEqual({ valid: false, issue: { index, field, text, spoken } });
  });
  it('画面に出す語句は句点のない 10 字以内で、読み上げは全文', () => {
    const conditions = validateConditions({ beanWeight: '0', waterWeight: '0', grind: '-1', waterTemp: '0' });
    const issues = [
      ...(conditions.valid ? [] : Object.values(conditions.errors)),
      ...[at(0, { water: '0' }), at(1, { water: '40' }), at(1, { water: '260' }), at(1, { start: '' }), at(0, { end: '0:75' }), at(1, { start: '0:15' })].map((input) => {
        const result = validatePours(input, 250);
        if (result.valid) throw new Error('誤りのはずの入力が通りました。');
        return result.issue;
      }),
    ];
    expect(issues).toHaveLength(10);
    for (const { text, spoken } of issues) {
      expect(text).toMatch(/^[^。]{1,10}$/);
      expect(spoken).toMatch(/。$/);
    }
  });
});
