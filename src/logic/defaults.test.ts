import type { Bean, Brew, Preset } from '@/domain/types';
import { SELF_ID } from '@/domain/people';
import { ALL_GEAR, defaultBeanId, defaultConditions, EMPTY_CONDITIONS, latestBrew, presetConditions, previousTaste, selectedPreset, withPreset } from './defaults';

function brew(id: number, beanId: number | null, startedAt: number, over: Partial<Brew> = {}): Brew {
  return {
    id,
    beanId,
    startedAt,
    durationSec: 150,
    pours: [],
    notes: '',
    tastes: [],
    invites: [],
    beanWeight: 18,
    waterWeight: 300,
    grind: 5,
    waterTemp: 92,
    ...over,
  };
}

const bean = (id: number, createdAt: number): Bean => ({
  id, name: `豆 ${id}`, roaster: '焙煎所', country: null, region: '', farm: '', variety: '', process: null, roast: null, priceJpy: null, notes: '', createdAt, updatedAt: createdAt,
});

describe('previousTaste', () => {
  it('その豆の直近の抽出の、自分の味わいだけを返し、未記録（null）と抽出なし（undefined）を分ける', () => {
    const taste = { strength: 1, bias: -1 };
    const rated = (personId: number) => ({ tastes: [{ personId, taste, notes: '' }] });
    const brews = [brew(1, 1, 200, rated(SELF_ID)), brew(2, 1, 100), brew(3, 2, 100, rated(SELF_ID)), brew(4, 2, 200, rated(2)), brew(5, null, 300, rated(SELF_ID))];
    expect(previousTaste(brews, 1)).toEqual(taste);
    expect(previousTaste(brews, 2)).toBeNull();
    expect(previousTaste(brews, 3)).toBeUndefined();
    expect(previousTaste(brews, null)).toEqual(taste);
  });
});

const preset = (id: number, selected: boolean, over: Partial<Preset> = {}): Preset => ({
  id, name: `プリセット ${id}`, country: null, beanWeight: 20, waterWeight: 180, grind: 30, waterTemp: 85, pours: [], selected, ...over,
});

describe('プリセットの条件', () => {
  it('選んでいるプリセットは 1 つか、なければ null', () => {
    expect(selectedPreset([preset(2, false), preset(1, true)])?.id).toBe(1);
    expect(selectedPreset([preset(1, false)])).toBeNull();
  });
  it('持っていない道具の値は写さず、プリセットは変えない', () => {
    const presets = [preset(1, true)];
    expect(presetConditions(presets, ALL_GEAR)).toMatchObject({ beanWeight: 20, waterWeight: 180, grind: 30, waterTemp: 85 });
    expect(presetConditions(presets, { grinder: false, thermometer: true })).toMatchObject({ beanWeight: 20, waterWeight: 180, grind: null, waterTemp: 85 });
    expect(presetConditions(presets, { grinder: true, thermometer: false })).toMatchObject({ grind: 30, waterTemp: null });
    expect(presets).toEqual([preset(1, true)]);
    expect(presetConditions([preset(1, false)], ALL_GEAR)).toBeNull();
  });
  it('条件をプリセットの値にし、プリセットで未入力の数字は、もとの値を残す', () => {
    const now = { beanWeight: 15, waterWeight: 250, grind: null, waterTemp: 92 };
    expect(withPreset(now, preset(1, true))).toEqual({ beanWeight: 20, waterWeight: 180, grind: 30, waterTemp: 85 });
    expect(withPreset(now, preset(1, true, { beanWeight: null, grind: null, waterTemp: null }))).toEqual({ beanWeight: 15, waterWeight: 180, grind: null, waterTemp: 92 });
  });
});

describe('defaultConditions', () => {
  it('1. 選んだ豆の前回の抽出を使う（他の豆が新しくても、プリセットを選んでいても）', () => {
    const brews = [
      brew(1, 1, 100, { waterWeight: 280 }),
      brew(2, 1, 200, { waterWeight: 290 }),
      brew(3, 2, 300, { waterWeight: 999 }),
    ];
    expect(defaultConditions(brews, 1).waterWeight).toBe(290);
    expect(defaultConditions(brews, 1, preset(1, true)).waterWeight).toBe(290);
  });
  it('2. その豆が初めてなら、選んでいるプリセットを使い、プリセットで未入力の数字は直近の抽出の値にする', () => {
    const brews = [brew(1, 1, 100, { waterWeight: 280, grind: 7 })];
    expect(defaultConditions(brews, 3, preset(1, true, { grind: null }))).toEqual({ beanWeight: 20, waterWeight: 180, grind: 7, waterTemp: 85 });
    expect(defaultConditions([], null, preset(1, true, { grind: null }))).toEqual({ beanWeight: 20, waterWeight: 180, grind: null, waterTemp: 85 });
  });
  it('3. プリセットを選んでいなければ直近の抽出（豆を問わない）を使う', () => {
    const brews = [brew(1, 1, 100, { waterWeight: 280 }), brew(2, null, 200, { waterWeight: 270 })];
    expect(defaultConditions(brews, 3).waterWeight).toBe(270);
  });
  it('4. 記録が 1 件もなければすべて未入力（アプリの既定値はない）', () => {
    expect(defaultConditions([], 1)).toEqual({ beanWeight: null, waterWeight: null, grind: null, waterTemp: null });
    expect(defaultConditions([], null)).toEqual(EMPTY_CONDITIONS);
  });
  it('豆なしの選択でも同じ順: 豆なしの前回 → プリセット → 直近 → 未入力', () => {
    const brews = [brew(1, null, 100, { waterWeight: 240 }), brew(2, 1, 200, { waterWeight: 260 })];
    expect(defaultConditions(brews, null, preset(1, true)).waterWeight).toBe(240);
    expect(defaultConditions([brew(2, 1, 200, { waterWeight: 260 })], null, preset(1, true)).waterWeight).toBe(180);
    expect(defaultConditions([brew(2, 1, 200, { waterWeight: 260 })], null).waterWeight).toBe(260);
  });
  it('前回の未入力はそのまま引き継ぐ', () => {
    expect(defaultConditions([brew(1, 1, 100, { beanWeight: null, waterWeight: null })], 1)).toEqual({ beanWeight: null, waterWeight: null, grind: 5, waterTemp: 92 });
  });
  it('抽出の条件だけを返す', () => {
    expect(Object.keys(defaultConditions([brew(1, 1, 100)], 1)).sort()).toEqual(['beanWeight', 'grind', 'waterTemp', 'waterWeight']);
  });
  it('latestBrew は開始時刻が最も新しいもの。空なら undefined', () => {
    expect(latestBrew([brew(1, 1, 5), brew(2, 1, 9), brew(3, 1, 7)])?.id).toBe(2);
    expect(latestBrew([])).toBeUndefined();
  });
});

describe('defaultBeanId', () => {
  it('1. 直近の抽出の豆（豆なしもありうる）', () => {
    expect(defaultBeanId([bean(1, 1), bean(2, 2)], [brew(1, 1, 200), brew(2, 2, 100)])).toBe(1);
    expect(defaultBeanId([bean(1, 1)], [brew(1, null, 200), brew(2, 1, 100)])).toBeNull();
  });
  it('2. 抽出がなければ最も新しく登録した豆', () => {
    expect(defaultBeanId([bean(1, 5), bean(2, 9), bean(3, 7)], [])).toBe(2);
  });
  it('3. 豆もなければ豆なし', () => {
    expect(defaultBeanId([], [])).toBeNull();
  });
});
