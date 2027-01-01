import { conditionRows, shownFields, spokenDelta, type Delta } from './conditions';

const none = { beanWeight: null, waterWeight: null, grind: null, waterTemp: null };

it.each<[boolean, boolean, Partial<Record<'grind' | 'waterTemp', number>>, string[], number]>([
  [true, true, {}, ['豆量', '湯量', '挽き目', '湯温'], 2],
  [false, true, {}, ['豆量', '湯量', '湯温'], 2],
  [true, false, {}, ['豆量', '湯量', '挽き目'], 2],
  [false, false, {}, ['豆量', '湯量'], 1],
  [false, false, { grind: 20 }, ['豆量', '湯量', '挽き目'], 2],
  [false, false, { waterTemp: 90 }, ['豆量', '湯量', '湯温'], 2],
  [false, false, { grind: 20, waterTemp: 90 }, ['豆量', '湯量', '挽き目', '湯温'], 2],
])('ミル %s、温度計 %s、値 %j で出す欄', (grinder, thermometer, values, names, rows) => {
  const gear = { grinder, thermometer }, conditions = { ...none, ...values };
  expect(shownFields(gear, conditions).map(({ name }) => name)).toEqual(names);
  expect(conditionRows(gear, conditions)).toBe(rows);
});

it.each<[Delta, string, string]>([
  [{ direction: 'down', amount: 17, look: 'pending' }, 'クリック', '17 クリック に下げる'],
  [{ direction: 'up', amount: 93, look: 'pending' }, '℃', '93 ℃ に上げる'],
  [{ direction: 'down', amount: 1, look: 'manual' }, 'クリック', '1 クリック 減らす'],
])('提案の動きの読み上げ: %j', (delta, unit, spoken) => {
  expect(spokenDelta(delta, unit)).toBe(spoken);
});
