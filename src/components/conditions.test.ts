import { ALL_GEAR, EMPTY_CONDITIONS } from '@/logic/defaults';
import { shownFields, spokenDelta, type Delta } from './conditions';

it.each<[Delta, string, string]>([
  [{ direction: 'down', amount: 17, look: 'pending' }, 'クリック', '17 クリック に下げる'],
  [{ direction: 'up', amount: 93, look: 'pending' }, '℃', '93 ℃ に上げる'],
  [{ direction: 'down', amount: 1, look: 'manual' }, 'クリック', '1 クリック 減らす'],
])('提案の動きの読み上げ: %j', (delta, unit, spoken) => {
  expect(spokenDelta(delta, unit)).toBe(spoken);
});

describe('画面に出す条件の項目', () => {
  const none = { grinder: false, thermometer: false };
  const shown = (...args: Parameters<typeof shownFields>) => shownFields(...args).map(({ field }) => field);
  it('持っていない道具の項目は、値がなければ出さない', () => {
    expect(shown(EMPTY_CONDITIONS, ALL_GEAR, [])).toEqual(['beanWeight', 'waterWeight', 'grind', 'waterTemp']);
    expect(shown(EMPTY_CONDITIONS, { grinder: true, thermometer: false }, [])).toEqual(['beanWeight', 'waterWeight', 'grind']);
    expect(shown(EMPTY_CONDITIONS, none, [])).toEqual(['beanWeight', 'waterWeight']);
  });
  it('値があるか、その画面で値を消した項目は、道具がなくても出す', () => {
    expect(shown({ ...EMPTY_CONDITIONS, waterTemp: 90 }, none, [])).toEqual(['beanWeight', 'waterWeight', 'waterTemp']);
    expect(shown(EMPTY_CONDITIONS, none, ['grind'])).toEqual(['beanWeight', 'waterWeight', 'grind']);
  });
});
