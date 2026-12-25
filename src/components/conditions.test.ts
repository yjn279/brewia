import { spokenDelta, type Delta } from './conditions';

it.each<[Delta, string, string]>([
  [{ direction: 'down', amount: 17, look: 'pending' }, 'クリック', '17 クリック に下げる'],
  [{ direction: 'up', amount: 93, look: 'pending' }, '℃', '93 ℃ に上げる'],
  [{ direction: 'down', amount: 1, look: 'manual' }, 'クリック', '1 クリック 減らす'],
])('提案の動きの読み上げ: %j', (delta, unit, spoken) => {
  expect(spokenDelta(delta, unit)).toBe(spoken);
});
