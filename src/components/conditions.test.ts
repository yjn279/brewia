import { conditionRows, deltaText, shownFields, spokenDelta, type Delta } from './conditions';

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

it.each<[Delta, string, string, string]>([
  [{ look: 'pending', from: 19, to: 17 }, 'クリック', '−2', '17 クリック に下げる'],
  [{ look: 'pending', from: 92.2, to: 92.5 }, '℃', '+0.3', '92.5 ℃ に上げる'],
  [{ look: 'pending', from: null, to: 17 }, 'クリック', '17 クリック', '17 クリック にする'],
  [{ look: 'manual', from: null, change: -2 }, 'クリック', '−2 クリック', '2 クリック 減らす'],
  [{ look: 'manual', from: 20, change: 1 }, 'クリック', '+1', '1 クリック 増やす'],
])('提案の差と読み上げ: %j', (delta, unit, text, spoken) => {
  expect(deltaText(delta, unit)).toBe(text);
  expect(spokenDelta(delta, unit)).toBe(spoken);
});
