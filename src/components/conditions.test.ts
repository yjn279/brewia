import { shownConditions, spokenDelta, type Delta } from './conditions';

it.each<[Delta, string, string]>([
  [{ direction: 'down', amount: 17, look: 'pending' }, 'クリック', '17 クリック に下げる'],
  [{ direction: 'up', amount: 93, look: 'pending' }, '℃', '93 ℃ に上げる'],
  [{ direction: 'down', amount: 1, look: 'manual' }, 'クリック', '1 クリック 減らす'],
])('提案の動きの読み上げ: %j', (delta, unit, spoken) => {
  expect(spokenDelta(delta, unit)).toBe(spoken);
});

it('器具がない項目は、値がないときだけ出さない', () => {
  const none = { grinder: false, thermometer: false };
  const shown = (grind: number | null, waterTemp: number | null, gear: Parameters<typeof shownConditions>[1]) =>
    shownConditions({ beanWeight: null, waterWeight: null, grind, waterTemp }, gear).map(({ field }) => field);
  expect(shown(null, null, none)).toEqual(['beanWeight', 'waterWeight']);
  expect(shown(20, null, none)).toEqual(['beanWeight', 'waterWeight', 'grind']);
  expect(shown(null, 90, none)).toEqual(['beanWeight', 'waterWeight', 'waterTemp']);
  expect(shown(null, null, { grinder: false, thermometer: true })).toEqual(['beanWeight', 'waterWeight', 'waterTemp']);
  expect(shown(null, null, 'loading')).toHaveLength(4);
});
