import { EMPTY_CONDITIONS } from '@/logic/defaults';
import type { Pour } from '@/domain/types';
import { conditionFacts, conditionsForm, pourWatersForm, spokenConditions, validateConditions, validatePourWaters } from './conditions';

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
  it('表示の単位と未入力を明示し、挽き目 0 を未入力と区別する', () => {
    expect(conditionFacts(filled)).toEqual([
      { field: 'beanWeight', label: '豆', value: '15', unit: 'g', spokenValue: '15 g', unset: false }, { field: 'waterWeight', label: '湯', value: '250', unit: 'g', spokenValue: '250 g', unset: false },
      { field: 'grind', label: '挽き目', value: '-', unit: null, spokenValue: '未設定', unset: true }, { field: 'waterTemp', label: '湯温', value: '-', unit: null, spokenValue: '未設定', unset: true },
    ]);
    expect(conditionFacts({ ...filled, grind: 0, waterTemp: 92 }).slice(2)).toEqual([{ field: 'grind', label: '挽き目', value: '0', unit: 'クリック', spokenValue: '0 クリック', unset: false }, { field: 'waterTemp', label: '湯温', value: '92', unit: '℃', spokenValue: '92 ℃', unset: false }]);
    expect(conditionFacts(EMPTY_CONDITIONS).map((fact) => fact.value)).toEqual(['-', '-', '-', '-']);
  });
  it('読み上げは「豆 15 g、湯 250 g、挽き目 0 クリック、湯温 92 ℃」の形で、未入力は「未設定」', () => {
    expect(spokenConditions(filled)).toBe('豆 15 g、湯 250 g、挽き目 未設定、湯温 未設定');
    expect(spokenConditions({ ...filled, grind: 0, waterTemp: 92 })).toBe('豆 15 g、湯 250 g、挽き目 0 クリック、湯温 92 ℃');
    expect(spokenConditions(EMPTY_CONDITIONS)).toBe('豆 未設定、湯 未設定、挽き目 未設定、湯温 未設定');
  });
});

describe('投目の累計湯量の入力', () => {
  const pours: Pour[] = [{ start: 0, end: 20, water: 50 }, { start: 30, end: 45, water: null }];
  it('欄は投目の順で、未入力は空欄', () => {
    expect(pourWatersForm(pours)).toEqual(['50', '']);
  });
  it('空欄は未入力のまま、入力は全角も読み、注ぎ始め・注ぎ終わりは変えない', () => {
    expect(validatePourWaters(pours, ['５０', ' '], 250)).toEqual({ valid: true, pours: [{ start: 0, end: 20, water: 50 }, { start: 30, end: 45, water: null }] });
    expect(validatePourWaters(pours, ['', '250'], 250)).toEqual({ valid: true, pours: [{ start: 0, end: 20, water: null }, { start: 30, end: 45, water: 250 }] });
    expect(validatePourWaters(pours, ['50', '300'], null)).toMatchObject({ valid: true });
  });
  it.each([
    ['0 以下', ['0', ''], 250, 0, '0 より大きい数', '1 投目の累計湯量は 0 より大きい数で入力してください。'],
    ['数でない', ['50', 'abc'], 250, 1, '0 より大きい数', '2 投目の累計湯量は 0 より大きい数で入力してください。'],
    ['前の投目より少ない', ['100', '90'], 250, 1, '前の投目以上', '2 投目の累計湯量を、前の投目の累計湯量以上にしてください。'],
    ['湯量より多い', ['50', '260'], 250, 1, '湯量以下', '2 投目の累計湯量を、湯量以下にしてください。'],
  ] as const)('%s累計湯量は、その投目の誤りになる', (_, waters, waterWeight, index, text, spoken) => {
    expect(validatePourWaters(pours, waters, waterWeight)).toEqual({ valid: false, issue: { index, text, spoken } });
  });
  it('画面に出す語句は句点のない 10 字以内で、読み上げは全文', () => {
    const conditions = validateConditions({ beanWeight: '0', waterWeight: '0', grind: '-1', waterTemp: '0' });
    const issues = [
      ...(conditions.valid ? [] : Object.values(conditions.errors)),
      ...[['0', ''], ['100', '90'], ['50', '260']].map((waters) => {
        const result = validatePourWaters(pours, waters, 250);
        if (result.valid) throw new Error('誤りのはずの入力が通りました。');
        return result.issue;
      }),
    ];
    expect(issues).toHaveLength(7);
    for (const { text, spoken } of issues) {
      expect(text).toMatch(/^[^。]{1,10}$/);
      expect(spoken).toMatch(/。$/);
    }
  });
  it('欄の数が投目と合わなければ例外', () => {
    expect(() => validatePourWaters(pours, ['50'], 250)).toThrow();
  });
});
