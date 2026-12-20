import { APP_DEFAULT_CONDITIONS } from '@/logic/defaults';
import { conditionFacts, conditionsForm, spokenConditions, validateConditions } from './conditions';

const initial = () => conditionsForm(APP_DEFAULT_CONDITIONS);

describe('抽出条件の入力', () => {
  it('既定値だけで開始でき、任意項目は未設定のまま残る', () => {
    expect(validateConditions(initial())).toEqual({ valid: true, conditions: APP_DEFAULT_CONDITIONS });
  });
  it('小数・全角数字を読み、挽き目 0 を未設定と区別する', () => {
    expect(validateConditions({ ...initial(), beanWeight: ' １５．５ ', grind: '0', waterTemp: '９２', pours: [{ time: '０', water: '５０．５' }] })).toMatchObject({
      valid: true, conditions: { beanWeight: 15.5, grind: 0, waterTemp: 92, pours: [{ time: 0, water: 50.5 }] },
    });
  });
  it.each(['', '0', '-1', 'NaN', 'Infinity', '1e3', '0x10', '1,000', '1.2.3', '9'.repeat(400)])('豆量と湯量の不正な入力を拒否する: %s', (value) => {
    expect(validateConditions({ ...initial(), beanWeight: value, waterWeight: value })).toMatchObject({ valid: false, errors: { beanWeight: expect.any(String), waterWeight: expect.any(String) } });
  });
  it.each(['-1', 'NaN', 'abc'])('挽き目の不正な入力を拒否する: %s', (grind) => {
    expect(validateConditions({ ...initial(), grind })).toMatchObject({ valid: false, errors: { grind: expect.any(String) } });
  });
  it.each(['0', '100.1', 'NaN'])('湯温の範囲を検証する: %s', (waterTemp) => {
    expect(validateConditions({ ...initial(), waterTemp })).toMatchObject({ valid: false, errors: { waterTemp: expect.any(String) } });
  });
  it.each([
    [{ time: '1.5', water: '10' }],
    [{ time: '0', water: '0' }], [{ time: '0', water: '251' }],
    [{ time: '0', water: '50' }, { time: '0', water: '100' }],
    [{ time: '30', water: '50' }, { time: '20', water: '100' }],
    [{ time: '0', water: '50' }, { time: '30', water: '50' }],
    [{ time: '0', water: '100' }, { time: '30', water: '50' }],
  ])('注湯の未入力・順序・累計湯量を検証する', (...pours) => {
    expect(validateConditions({ ...initial(), pours })).toMatchObject({ valid: false, errors: { pours: expect.any(String) } });
  });
  it.each([
    [{ time: '', water: '' }], [{ time: '', water: '10' }], [{ time: '0', water: ' ' }],
  ])('空欄の手順は未入力として条件にしない: %o', (pour) => {
    expect(validateConditions({ ...initial(), pours: [pour] })).toEqual({ valid: false, errors: { pours: '1 投目の経過秒と累計湯量を入れてください。' }, pourMissing: true });
  });
  it('入力した値の誤りは未入力と区別する', () => {
    expect(validateConditions({ ...initial(), pours: [{ time: '0', water: '50' }, { time: '30', water: '0' }] })).toMatchObject({ valid: false, pourMissing: false });
  });
  it('追加・変更・削除した手順をそのまま条件にする', () => {
    const form = { ...initial(), pours: [{ time: '0', water: '50' }, { time: '30', water: '250' }] };
    expect(validateConditions(form)).toMatchObject({ valid: true, conditions: { pours: [{ time: 0, water: 50 }, { time: 30, water: 250 }] } });
    expect(validateConditions({ ...form, pours: form.pours.slice(1) })).toMatchObject({ valid: true, conditions: { pours: [{ time: 30, water: 250 }] } });
    expect(validateConditions({ ...form, pours: [] })).toMatchObject({ valid: true, conditions: { pours: [] } });
  });
  it('表示の単位と未設定を明示し、挽き目 0 を未設定と区別する', () => {
    expect(conditionFacts(APP_DEFAULT_CONDITIONS)).toEqual([
      { field: 'beanWeight', label: '豆', value: '15', unit: 'g', spokenValue: '15 g', unset: false }, { field: 'waterWeight', label: '湯', value: '250', unit: 'g', spokenValue: '250 g', unset: false },
      { field: 'grind', label: '挽き目', value: '—', unit: null, spokenValue: '未設定', unset: true }, { field: 'waterTemp', label: '湯温', value: '—', unit: null, spokenValue: '未設定', unset: true },
    ]);
    expect(conditionFacts({ ...APP_DEFAULT_CONDITIONS, grind: 0, waterTemp: 92 }).slice(2)).toEqual([{ field: 'grind', label: '挽き目', value: '0', unit: null, spokenValue: '0', unset: false }, { field: 'waterTemp', label: '湯温', value: '92', unit: '℃', spokenValue: '92 ℃', unset: false }]);
  });
  it('読み上げは「豆 15 g、湯 250 g、挽き目 未設定、湯温 未設定」の形', () => {
    expect(spokenConditions(APP_DEFAULT_CONDITIONS)).toBe('豆 15 g、湯 250 g、挽き目 未設定、湯温 未設定');
    expect(spokenConditions({ ...APP_DEFAULT_CONDITIONS, grind: 0, waterTemp: 92 })).toBe('豆 15 g、湯 250 g、挽き目 0、湯温 92 ℃');
  });
});
