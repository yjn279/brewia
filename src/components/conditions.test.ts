import { spokenDelta, type Delta } from './conditions';

it.each<[Delta, string, string]>([
  [{ direction: 'down', amount: 17, look: 'pending' }, 'クリック', '17 クリック に下げる'],
  [{ direction: 'up', amount: 93, look: 'pending' }, '℃', '93 ℃ に上げる'],
  [{ direction: 'down', amount: 1, look: 'manual' }, 'クリック', '1 クリック 減らす'],
  [{ direction: 'up', amount: null, look: 'manual' }, 'g', '増やす'],
  [{ direction: 'down', amount: null, look: 'blocked' }, 'クリック', 'これ以上動かせない'],
])('提案の動きの読み上げ: %j', (delta, unit, spoken) => {
  expect(spokenDelta(delta, unit)).toBe(spoken);
});
