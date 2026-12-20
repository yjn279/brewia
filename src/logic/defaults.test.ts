import type { Brew } from '@/domain/types';
import { APP_DEFAULT_CONDITIONS, defaultConditions, latestBrew } from './defaults';

function brew(id: number, beanId: number, startedAt: number, over: Partial<Brew> = {}): Brew {
  return {
    id,
    beanId,
    startedAt,
    durationSec: 150,
    laps: [],
    notes: '',
    taste: null,
    beanWeight: 18,
    waterWeight: 300,
    grind: 5,
    waterTemp: 92,
    pours: [{ time: 0, water: 60 }],
    ...over,
  };
}

describe('defaultConditions', () => {
  it('1. 選んだ豆の前回の抽出を使う（他の豆が新しくても）', () => {
    const brews = [
      brew(1, 1, 100, { waterWeight: 280 }),
      brew(2, 1, 200, { waterWeight: 290 }),
      brew(3, 2, 300, { waterWeight: 999 }),
    ];
    expect(defaultConditions(brews, 1).waterWeight).toBe(290);
  });
  it('2. その豆が初めてなら直近の抽出（他の豆）を使う', () => {
    const brews = [brew(1, 1, 100, { waterWeight: 280 }), brew(2, 2, 200, { waterWeight: 270 })];
    expect(defaultConditions(brews, 3).waterWeight).toBe(270);
  });
  it('3. 記録が 1 件もなければアプリ既定値', () => {
    expect(defaultConditions([], 1)).toEqual({
      beanWeight: 15,
      waterWeight: 250,
      grind: null,
      waterTemp: null,
      pours: [],
    });
  });
  it('抽出の条件だけを複製して返す（元を変更しても影響しない）', () => {
    const b = brew(1, 1, 100);
    const c = defaultConditions([b], 1);
    expect(Object.keys(c).sort()).toEqual(['beanWeight', 'grind', 'pours', 'waterTemp', 'waterWeight']);
    c.pours[0].water = 1;
    expect(b.pours[0].water).toBe(60);
    expect(APP_DEFAULT_CONDITIONS.pours).toEqual([]);
  });
  it('latestBrew は開始時刻が最も新しいもの。空なら undefined', () => {
    expect(latestBrew([brew(1, 1, 5), brew(2, 1, 9), brew(3, 1, 7)])?.id).toBe(2);
    expect(latestBrew([])).toBeUndefined();
  });
});
