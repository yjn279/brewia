import { SELF_ID } from '@/domain/people';
import type { Brew, Taste } from '@/domain/types';
import { latestBrew } from './defaults';
import { dialSpecs } from './dial';
import { pourCurve } from './plan';
import { pastTaste, suggestNext } from './suggest';
import { effects, learn } from './suggestModel';

/** ゲストの味わいも加えた抽出。 */
const withFriend = (own: Brew, taste: Taste, personId = 2): Brew => ({ ...own, tastes: [...own.tastes, { personId, taste, notes: '' }] });

let seq = 0;
function brew(startedAt: number, taste: Taste | null, over: Partial<Brew> = {}): Brew {
  seq += 1;
  return {
    id: seq,
    beanId: 1,
    startedAt,
    durationSec: 150,
    pours: [],
    notes: '',
    tastes: taste === null ? [] : [{ personId: SELF_ID, taste, notes: '' }],
    invites: [],
    beanWeight: 15,
    waterWeight: 250,
    grind: 10,
    waterTemp: 92,
    ...over,
  };
}
const t = (strength: number, bias: number): Taste => ({ strength, bias });

/** 18 g・300 g・18 クリック・90 ℃で、60 g ずつ 5 投。 */
const fivePours = [60, 120, 180, 240, 300].map((water, i) => ({ start: i * 30, end: i * 30 + 10, water }));
const fiveCups = { beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 90, pours: fivePours };

describe('提案なし', () => {
  it('抽出がなければ null', () => {
    expect(suggestNext([], 1)).toBeNull();
  });
  it('最新の味わいが未記録なら null（古い味わいがあっても）', () => {
    expect(suggestNext([brew(1, t(1, 0)), brew(2, null)], 1)).toBeNull();
  });
  it('他の豆の記録は使わない', () => {
    expect(suggestNext([brew(1, t(1, 0), { beanId: 2 })], 1)).toBeNull();
  });
});

describe('ゲストの味わい', () => {
  const cup = (self: Taste, guest?: Taste, pours = fivePours) => {
    const own = brew(1, self, { ...fiveCups, pours });
    return [guest ? withFriend(own, guest) : own];
  };

  it.each([[fivePours], [[]]])('自分が酸っぱければ、ゲストがちょうどよくても酸っぱくても、挽き目を 1 クリック細かくするだけ（投目 %#）', (pours) => {
    for (const guest of [undefined, t(0, 0), t(0, -1)]) {
      const s = suggestNext(cup(t(0, -1), guest, pours), 1)!;
      expect(s.conditions).toEqual({ beanWeight: 18, waterWeight: 300, grind: 17, waterTemp: 90 });
      expect(s.changes).toHaveLength(1);
      expect(s.plan).toBeUndefined();
    }
  });

  it('自分がちょうどよいとき、ゲストの評価で試す向きが変わる', () => {
    expect(suggestNext(cup(t(0, 0), t(0, -1)), 1)?.conditions).toEqual({ beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 91 });
    expect(suggestNext(cup(t(0, 0), t(0, 1)), 1)?.conditions).toEqual({ beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 89 });
  });

  it('2 人とも同じ向きに外れたら前回の味のずれを大きく、割れたら小さく見積もる', () => {
    const offset = (brews: Brew[]) => {
      const recipe = { ...fiveCups, curve: pourCurve(fivePours, 300) };
      return learn(brews.map((b) => ({ ...b, curve: recipe.curve })), false)(recipe, recipe);
    };
    const alone = offset(cup(t(0, -1)));
    expect(offset(cup(t(0, -1), t(0, -1)))).toBeGreaterThan(alone);
    expect(offset(cup(t(0, -1), t(0, 1)))).toBeLessThan(alone);
  });

  it('ゲストだけが評価した抽出からも学び、だれも評価していない抽出とほかの豆は使わない', () => {
    const latest = brew(3, t(0, 1));
    const guests = [withFriend(brew(1, null), t(0, 0)), withFriend(brew(2, null, { grind: 8 }), t(0, -1))];
    const learned = suggestNext([latest, ...guests], 1);
    expect(learned).not.toEqual(suggestNext([latest], 1));
    const others = [brew(2, null, { grind: 30 }), withFriend(brew(2, t(1, 1), { beanId: 2 }), t(1, 1))];
    expect(suggestNext([latest, ...guests, ...others], 1)).toEqual(learned);
  });

  it('評価の並び順で、見積もりは変わらない', () => {
    const history = [
      withFriend(withFriend(brew(1, t(1, -1)), t(-1, 0)), t(0, 1), 3),
      withFriend(withFriend(brew(2, t(0, 1), { grind: 12 }), t(0, 0)), t(-1, -1), 3),
    ].map((b) => ({ ...b, curve: null }));
    const loss = (brews: typeof history) => learn(brews, false)({ ...brews[1], grind: 11 }, brews[1]);
    const reversed = history.map((b) => ({ ...b, tastes: [...b.tastes].reverse() }));
    expect(loss(reversed)).toBeCloseTo(loss(history), 10);
  });

  it('自分の味わいが未記録なら、ゲストの味わいがあっても提案は出ない', () => {
    expect(suggestNext([withFriend(brew(1, null), t(1, 0))], 1)).toBeNull();
  });
});

describe('プリセットを選んで淹れ続ける', () => {
  /** 提案を反映しながら、プリセットの予定を選んだまま cups 杯淹れる。 */
  const keepBrewing = (rate: (recipe: typeof fiveCups) => Taste, cups: number) => {
    const brews: Brew[] = [];
    let recipe = fiveCups;
    return Array.from({ length: cups }, (_, i) => {
      const taste = rate(recipe);
      brews.push(brew(i, taste, recipe));
      const s = suggestNext(brews, 1, fivePours)!;
      recipe = { ...fiveCups, ...s.conditions, pours: s.plan ?? fivePours } as typeof fiveCups;
      return { taste, next: recipe };
    });
  };

  it.each([1, -1])('濃さ %i が続いても、同じ提案を続けて出さない', (strength) => {
    const steps = keepBrewing(() => t(strength, 0), 8);
    steps.slice(1).forEach(({ next }, i) => expect(next).not.toEqual(steps[i].next));
  });

  it.each([1.2, -1.2])('濃さが好みから %d ずれた人にも、ちょうどよい杯が出る', (offset) => {
    // アプリの初めの仮定のとおりに味が変わる飲み手。
    const weights = [-0.45, 0.25, 0.38, 0.4, 0];
    const recipeOf = (r: typeof fiveCups) => ({ ...r, curve: pourCurve(r.pours, r.waterWeight) });
    const steps = keepBrewing((recipe) => {
      const value = effects(recipeOf(fiveCups), recipeOf(recipe)).reduce((sum, x, i) => sum + weights[i] * x, offset);
      return t(value > 0.5 ? 1 : value < -0.5 ? -1 : 0, 0);
    }, 8);
    expect(steps.map(({ taste }) => taste.strength)).toContain(0);
  });
});

describe('どんな条件と評価でも', () => {
  const empty = { beanWeight: null, waterWeight: null, grind: null, waterTemp: null };
  const lowest = { beanWeight: 0.5, waterWeight: 5, grind: 0, waterTemp: 1 };
  const highest = { beanWeight: 100, waterWeight: 2000, grind: 500, waterTemp: 100 };
  const pourSets = [
    [],
    [{ start: 0, end: 30, water: 300 }],
    fivePours,
    Array.from({ length: 12 }, (_, i) => ({ start: i * 20, end: i * 20 + 10, water: (i + 1) * 25 })),
    fivePours.map((p) => ({ ...p, water: null })),
  ];
  const recipes = [{}, empty, lowest, highest].flatMap((over) => pourSets.map((pours) => ({ ...fiveCups, ...over, pours })));
  const tastes = [-1, 0, 1].flatMap((strength) => [-1, 0, 1].map((bias) => t(strength, bias)));
  const keys = ['beanWeight', 'waterWeight', 'grind', 'waterTemp'] as const;

  it('変える所は多くて 1 か所で、値はダイヤルの範囲と目盛りに収まる', () => {
    for (const recipe of recipes) {
      for (const taste of tastes) {
        // 投数の違う抽出と、ゲストが 2 人いる抽出を前に置く。
        const brews = [
          brew(1, t(1, 1), { ...fiveCups, pours: pourSets[1] }),
          withFriend(withFriend(brew(2, null, recipe), t(-1, 0)), t(0, 1), 3),
          withFriend(brew(3, taste, recipe), t(1, -1)),
        ];
        for (const preset of [undefined, ...pourSets]) {
          const s = suggestNext(brews, 1, preset)!;
          const changed = keys.filter((key) => s.conditions[key] !== recipe[key]);
          expect(changed.length).toBeLessThanOrEqual(1);
          for (const key of changed) {
            const value = s.conditions[key]!;
            const { min, max, step } = dialSpecs[key];
            expect(value).toBeGreaterThanOrEqual(min);
            expect(value).toBeLessThanOrEqual(max);
            expect(Number.isInteger(Number((value / step).toPrecision(12)))).toBe(true);
          }
          expect(s.changes).toHaveLength(1);
          expect(JSON.stringify(s)).not.toContain('NaN');
          for (const pour of s.plan ?? []) expect(Object.values(pour).every((v) => v === null || Number.isFinite(v))).toBe(true);
        }
      }
    }
  });
});

describe('前回の味わいの言い表し', () => {
  it.each([
    [1, 0, '濃かった'], [-1, 0, '薄かった'], [0, -1, '酸っぱかった'], [0, 1, '苦かった'], [0, 0, 'ちょうどよかった'],
    [1, -1, '濃くて酸っぱかった'], [1, 1, '濃くて苦かった'], [-1, -1, '薄くて酸っぱかった'], [-1, 1, '薄くて苦かった'],
  ])('濃さ %i・偏り %i は「%s」', (strength, bias, words) => {
    expect(pastTaste(t(strength, bias))).toBe(words);
  });
});

describe('ちょうどよかったあとの探索', () => {
  const good = fiveCups;

  it('満足して止まらず、味が崩れにくい所を 1 か所だけ少し変えて試す', () => {
    expect(suggestNext([brew(1, t(0, 0), good)], 1)).toMatchObject({
      kind: 'adjust', conditions: { beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 89 },
      changes: [{ change: '湯温を 1 ℃ 下げます', basis: '前回はちょうどよかった', applied: true }],
    });
  });
  it('ちょうどよいままなら、近くを数杯試して、同じ条件に落ち着く', () => {
    const brews: Brew[] = [];
    let next: Partial<Brew> = good;
    const kinds = Array.from({ length: 12 }, (_, i) => {
      brews.push(brew(i, t(0, 0), next));
      const s = suggestNext(brews, 1)!;
      next = { ...s.conditions, pours: s.plan ?? next.pours };
      return s.kind;
    });
    const settled = kinds.indexOf('keep');
    expect(settled).toBeGreaterThan(1);
    expect(kinds.slice(settled).every((kind) => kind === 'keep')).toBe(true);
    expect(next).toMatchObject({ beanWeight: 18, waterWeight: 300, grind: 18 });
    expect(Math.abs(next.waterTemp! - 90)).toBeLessThanOrEqual(3);
  });
  it('試して外れたら、ちょうどよかった条件に戻す', () => {
    const plain = { ...good, pours: [] };
    const brews = [brew(1, t(0, -1), plain), brew(2, t(0, 0), { ...plain, grind: 17 }), brew(3, t(0, -1), { ...plain, grind: 17, waterTemp: 89 })];
    expect(suggestNext(brews, 1)?.conditions).toEqual({ beanWeight: 18, waterWeight: 300, grind: 17, waterTemp: 90 });
  });
  it('何度もちょうどよかった条件は、一度外れただけでは変えない', () => {
    const plain = { ...good, pours: [] };
    const brews = [1, 2, 3, 4, 5].map((at) => brew(at, t(0, 0), plain));
    expect(suggestNext([...brews, brew(6, t(0, -1), plain)], 1)).toMatchObject({ kind: 'keep', changes: [{ basis: '前回は酸っぱかった' }] });
  });
  it('変えられる数字がなければ、同じ条件を続ける', () => {
    const empty = { beanWeight: null, waterWeight: null, grind: null, waterTemp: null };
    expect(suggestNext([brew(1, t(0, 0), empty)], 1)).toEqual({
      kind: 'keep', conditions: empty, changes: [{ change: 'この条件を続けます', basis: '前回はちょうどよかった', applied: true, moves: [] }],
    });
  });
});

describe('本人の二軸に合わせた次の一杯', () => {
  it('濃くて苦いなら一つの操作で両軸を近づける。豆なしは豆なしの記録だけを見る', () => {
    const latest = brew(2, t(1, 1), { beanId: null });
    const expected = suggestNext([latest], null);
    expect(expected?.conditions).toEqual({ beanWeight: 15, waterWeight: 250, grind: 11, waterTemp: 92 });
    expect(expected?.changes).toHaveLength(1);
    expect(suggestNext([brew(3, t(0, 0)), latest, brew(1, t(-1, -1), { grind: 11 })], null)).toEqual(expected);
  });

  it.each([1, -1])('濃さが好みで偏り %i なら、注ぎ方の記録があっても、挽き目を 1 クリックだけ変える', (bias) => {
    const pours = [60, 120, 180, 240, 300].map((water, i) => ({ start: i * 30, end: i * 30 + 10, water }));
    const s = suggestNext([brew(1, t(0, bias), { beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 90, pours })], 1);
    expect(s?.conditions).toEqual({ beanWeight: 18, waterWeight: 300, grind: 18 + bias, waterTemp: 90 });
    expect(s?.changes).toHaveLength(1);
    expect(s?.plan).toBeUndefined();
  });

  it('薄くて苦いときも、濃くて酸っぱいときも、豆と湯を微調整の候補に含める', () => {
    expect(suggestNext([brew(1, t(-1, 1), { beanWeight: 12, waterWeight: 192 })], 1)?.conditions)
      .toEqual({ beanWeight: 12.5, waterWeight: 192, grind: 10, waterTemp: 92 });
    expect(suggestNext([brew(1, t(1, -1), { beanWeight: 20, waterWeight: 200 })], 1)?.conditions)
      .toEqual({ beanWeight: 20, waterWeight: 205, grind: 10, waterTemp: 92 });
  });

  it('目盛りの間からは動かす量だけ隣の目盛りに合わせる', () => {
    const water = brew(1, t(1, -1), { beanWeight: 30, waterWeight: 192, grind: null, waterTemp: null });
    expect(suggestNext([water], 1)?.conditions).toEqual({ beanWeight: 30, waterWeight: 195, grind: null, waterTemp: null });
    const beans = brew(1, t(1, -1), { beanWeight: 12.4, waterWeight: 192 });
    expect(suggestNext([beans], 1)?.conditions).toEqual({ beanWeight: 12, waterWeight: 192, grind: 10, waterTemp: 92 });
  });

  it('粗くしても苦いままなら、もう 1 クリック粗くする', () => {
    const first = brew(1, t(0, 1));
    expect(suggestNext([first], 1)?.conditions).toMatchObject({ grind: 11, waterTemp: 92 });
    const second = brew(2, t(0, 1), { grind: 11 });
    expect(suggestNext([second, first], 1)?.conditions).toEqual({ beanWeight: 15, waterWeight: 250, grind: 12, waterTemp: 92 });
  });

  it('湯温を下げて濃くなった記録が 1 組あっても、逆の効果とはみなさず、濃いのに湯温を上げない', () => {
    const first = brew(1, t(-1, -1));
    const second = brew(2, t(1, 0), { grind: 9, waterTemp: 90 });
    expect(suggestNext([second, first], 1)?.conditions.waterTemp).toBeLessThanOrEqual(90);
  });

  it('同じ時刻の抽出があっても、条件と味わいを前回の抽出（latestBrew）の 1 件から取る', () => {
    const latest = brew(5, t(0, 1), { grind: 20 });
    const twin = brew(5, t(-1, -1), { grind: 30, waterTemp: 80 });
    for (const brews of [[latest, twin], [twin, latest]]) {
      const source = latestBrew(brews)!;
      const suggested = suggestNext(brews, 1);
      expect(suggested?.changes[0].basis).toBe(source === latest ? '前回は苦かった' : '前回は薄くて酸っぱかった');
      expect(Math.abs(suggested!.conditions.grind! - source.grind!)).toBeLessThanOrEqual(1);
      expect(suggested?.conditions.grind).toBe(source === latest ? 21 : 29);
    }
  });

  it('隣のクリックで酸味から苦味に行き過ぎたら、すぐ戻さず湯温を下げる', () => {
    const latest = brew(2, t(0, 1));
    const previous = brew(1, t(0, -1), { grind: 11 });
    expect(suggestNext([latest, previous], 1)?.conditions).toEqual({ beanWeight: 15, waterWeight: 250, grind: 10, waterTemp: 91 });
  });

  it('同時調整の実績からも学ぶ。未評価の記録と他の豆は混ぜない', () => {
    const latest = brew(3, t(0, 1));
    const previous = brew(1, t(0, 0), { grind: 9, waterTemp: 91 });
    const learned = suggestNext([latest, previous], 1);
    expect(learned?.conditions).toMatchObject({ grind: 10, waterTemp: 91 });
    expect(suggestNext([latest], 1)?.conditions).toMatchObject({ grind: 11, waterTemp: 92 });
    expect(suggestNext([latest, previous, brew(2, null), brew(4, t(1, 1), { beanId: 2 })], 1)).toEqual(learned);
  });

  it('累計がどちらも未入力でも、投数が違う 2 杯の差からは学ばない', () => {
    const pours = Array.from({ length: 5 }, (_, i) => ({ start: i * 30, end: i * 30 + 15, water: null }));
    const latest = brew(2, t(0, 1), { pours });
    const previous = brew(1, t(0, 0), { grind: 9, waterTemp: 91, pours: pours.slice(0, 1) });
    expect(suggestNext([latest, previous], 1)).toEqual(suggestNext([latest], 1));
  });

  it.each([
    [{ beanWeight: 12.4, waterWeight: 192 }], [{ beanWeight: 12.3, waterWeight: 197 }], [{ beanWeight: 15, waterWeight: 250 }], [{ beanWeight: 1, waterWeight: 3 }],
  ])('変更後の豆量は 0.5 g、湯量は 5 g の目盛りに乗り、変更として出す値は元と違う（%j）', (over) => {
    for (const strength of [-1, 0, 1]) {
      for (const bias of [-1, 0, 1]) {
        const s = suggestNext([brew(1, t(strength, bias), over)], 1)!;
        const { beanWeight, waterWeight } = s.conditions;
        if (waterWeight !== over.waterWeight) expect(waterWeight! % 5).toBe(0);
        if (beanWeight !== over.beanWeight) expect((beanWeight! * 2) % 1).toBe(0);
        const base: Record<string, number> = over;
        for (const m of s.changes.flatMap((c) => c.moves)) {
          const key = m.field as 'beanWeight' | 'waterWeight';
          if (key !== 'beanWeight' && key !== 'waterWeight') continue;
          // 表示の量・向き・反映される値が一致し、同じ値への変更は出ない。
          expect(m.amount).toBeGreaterThan(0);
          expect(base[key] + (m.direction === 'up' ? m.amount : -m.amount)).toBeCloseTo(s.conditions[key]!);
          const word = key === 'beanWeight' ? '豆量' : '湯量';
          expect(s.changes.some((c) => c.change.startsWith(`${word}を ${m.amount} g ${m.direction === 'up' ? '増やし' : '減らし'}`))).toBe(true);
        }
      }
    }
  });

  it('全マスで数値と方向と反映内容が一致し、元の記録は変わらない', () => {
    for (const strength of [-1, 0, 1]) {
      for (const bias of [-1, 0, 1]) {
        const latest = brew(1, t(strength, bias));
        const s = suggestNext([latest], 1)!;
        expect(s.changes).toHaveLength(1);
        const expected = { beanWeight: 15, waterWeight: 250, grind: 10, waterTemp: 92 };
        for (const m of s.changes.flatMap((c) => c.moves)) {
          expect(m.applied).toBe(true);
          expect(m.amount).toBeLessThanOrEqual({ beanWeight: 0.5, waterWeight: 5, grind: 1, waterTemp: 1 }[m.field]);
          expected[m.field] += m.direction === 'up' ? m.amount : -m.amount;
        }
        expect(s.conditions).toEqual(expected);
        expect(latest).toMatchObject({ beanWeight: 15, waterWeight: 250, grind: 10, waterTemp: 92 });
      }
    }
  });

  it('未入力は埋めない。反映できる値がなければ手元の操作を示す', () => {
    const empty = { beanWeight: null, waterWeight: null, grind: null, waterTemp: null };
    expect(suggestNext([brew(1, t(0, -1), empty)], 1)).toMatchObject({
      conditions: empty, changes: [{ applied: false, change: '挽き目を 1 クリック細かくしてください' }],
    });
    expect(suggestNext([brew(1, t(1, 0), empty)], 1)?.changes[0].change).toBe('湯量を 5 g 増やしてください');
  });

  it('上下限を越えず、豆量以下の湯量にしない', () => {
    for (const grind of [0, 500]) {
      for (const waterTemp of [1, 100]) {
        for (const bias of [-1, 1]) {
          const s = suggestNext([brew(1, t(-1, bias), { grind, waterTemp, waterWeight: 20 })], 1);
          if (!s) continue;
          expect(s.conditions.grind).toBeGreaterThanOrEqual(0);
          expect(s.conditions.grind).toBeLessThanOrEqual(500);
          expect(s.conditions.waterTemp).toBeGreaterThanOrEqual(1);
          expect(s.conditions.waterTemp).toBeLessThanOrEqual(100);
          expect(s.conditions.waterWeight!).toBeGreaterThan(s.conditions.beanWeight!);
        }
      }
    }
  });

  it('配分を変えた結果が偶然 4:6 になっても、実際に調整する投目を知らせる', () => {
    const pours = [50, 95, 150, 200, 250].map((water, i) => ({ start: i * 45, end: i * 45 + 20, water }));
    const suggested = suggestNext([brew(1, t(0, 1), { grind: null, pours })], 1);
    expect(suggested?.plan?.map((p) => p.water)).toEqual([55, 100, 155, 205, 250]);
    expect(suggested?.changes[0].change).toBe('1 投目を 55 g に増やし、5 投目を減らします');
  });

  it('実績をもとに時間や配分を調整する。未入力の実績なら、指定の予定があるときだけ調整する', () => {
    const pours = [50, 100, 150, 200, 250].map((water, i) => ({ start: i * 45, end: i * 45 + 20, water }));
    const s = suggestNext([brew(1, t(1, 0), { pours })], 1);
    expect(s?.plan?.at(-1)).toEqual({ start: 160, end: 180, water: 250 });
    expect(s?.changes[0].change).toBe('注ぎ終わりを 3 分 0 秒 に早めます');
    const missing = brew(1, t(0, 1), { grind: null, pours: [{ start: 0, end: 200, water: null }] });
    expect(suggestNext([missing], 1)?.plan).toBeUndefined();
    expect(suggestNext([missing], 1, pours)?.plan?.map((p) => p.water)).toEqual([55, 100, 150, 200, 250]);
    expect(pours[0].water).toBe(50);
  });
});
