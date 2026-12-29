import { SELF_ID } from '@/domain/people';
import type { Brew, BrewConditions, Pour, Taste } from '@/domain/types';
import { latestBrew } from './defaults';
import { dialSpecs } from './dial';
import { planPours, pourCurve } from './plan';
import { pastTaste, suggestNext, type Suggestion } from './suggest';
import { learn, type Sample } from './suggestModel';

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
const empty = { beanWeight: null, waterWeight: null, grind: null, waterTemp: null };
const allTastes = [-1, 0, 1].flatMap((strength) => [-1, 0, 1].map((bias) => t(strength, bias)));
/** 外れた評価の 8 通り。 */
const offTastes = allTastes.filter(({ strength, bias }) => strength || bias);

/**
 * 提案の条件と注ぎ方を次に反映しながら cups 杯淹れ、各杯のあとの提案を返す。淹れた抽出は brews に入る。
 * プリセットを選んでいれば、毎回プリセットの予定を湯量に合わせて淹れる。record は投目の記録のしかた。
 */
function keepBrewing(
  rate: (cup: number, recipe: BrewConditions) => Taste, cups: number, presetSelected: boolean, record = (pours: Pour[]) => pours,
  brews: Brew[] = [],
) {
  let conditions = { beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 90 };
  let planned: Pour[] = fivePours;
  return Array.from({ length: cups }, (_, i) => {
    const pours = record(presetSelected ? planPours(fivePours, 300, conditions.waterWeight) : planned);
    brews.push(brew(i, rate(i, conditions), { ...conditions, pours }));
    const s = suggestNext(brews, 1, presetSelected)!;
    conditions = s.conditions as typeof conditions;
    planned = s.plan ?? planned;
    return s;
  });
}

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

  it.each([[fivePours], [[]]])('自分が酸っぱければ、ゲストの評価とプリセットの有無によらず、挽き目を 1 クリック細かくするだけ（投目 %#）', (pours) => {
    for (const guest of [undefined, t(0, 0), t(0, -1), t(0, 1)]) {
      for (const presetSelected of [false, true]) {
        const s = suggestNext(cup(t(0, -1), guest, pours), 1, presetSelected)!;
        expect(s.conditions).toEqual({ beanWeight: 18, waterWeight: 300, grind: 17, waterTemp: 90 });
        expect(s.plan).toBeUndefined();
      }
    }
  });

  it.each([[12, 192], [15, 250], [18, 300], [30, 450]])(
    '豆 %i g・湯 %i g では、自分とゲストの評価の 90 通りのどれでも、投目の記録とプリセットの有無によらず、豆量と湯量は変えない',
    (beanWeight, waterWeight) => {
      const scaled = fivePours.map((p) => ({ ...p, water: p.water * waterWeight / 300 }));
      for (const self of allTastes) {
        for (const guest of [undefined, ...allTastes]) {
          for (const pours of [scaled, []]) {
            const brews = [{ ...cup(self, guest)[0], beanWeight, waterWeight, pours }];
            for (const presetSelected of [false, true]) {
              expect(suggestNext(brews, 1, presetSelected)!.conditions).toMatchObject({ beanWeight, waterWeight });
            }
          }
        }
      }
    },
  );

  it.each([[t(1, -1), 55], [t(-1, 1), 65]])('自分だけが %j と付ければ、注ぎ方を変えて 1 投目を %i g にする', (taste, water) => {
    const s = suggestNext(cup(taste), 1)!;
    expect(s.conditions).toEqual({ beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 90 });
    expect(s.plan?.[0].water).toBe(water);
  });

  it('自分がちょうどよいとき、ゲストの評価で試す向きが変わる', () => {
    expect(suggestNext(cup(t(0, 0), t(0, -1)), 1)?.conditions).toEqual({ beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 91 });
    expect(suggestNext(cup(t(0, 0), t(0, 1)), 1)?.conditions).toEqual({ beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 89 });
  });

  it('2 人とも同じ向きに外れたら前回の味のずれを大きく、割れたら小さく見積もる', () => {
    const offset = (brews: Brew[]) => {
      const curve = pourCurve(fivePours, 300);
      return learn(brews.map((b) => ({ ...b, curve })))({ ...fiveCups, curve }).bias;
    };
    const alone = offset(cup(t(0, -1)));
    expect(offset(cup(t(0, -1), t(0, -1)))).toBeLessThan(alone);
    expect(offset(cup(t(0, -1), t(0, 1)))).toBeGreaterThan(alone);
    expect(offset(cup(t(0, -1), t(0, 1)))).toBeLessThan(0);
  });

  it('ゲストだけが評価した抽出からも学び、だれも評価していない抽出とほかの豆は使わない', () => {
    const first = brew(1, t(-1, -1), { ...fiveCups, grind: 17 });
    const latest = brew(3, t(-1, 0), fiveCups);
    const own = suggestNext([latest, first], 1);
    expect(own?.conditions).toMatchObject({ grind: 18, waterTemp: 91 });
    const between = brew(2, null, fiveCups);
    expect(suggestNext([latest, between, first], 1)).toEqual(own);
    expect(suggestNext([latest, brew(2, t(-1, 0), { ...fiveCups, beanId: 2 }), first], 1)).toEqual(own);
    expect(suggestNext([latest, withFriend(between, t(1, 0)), first], 1)).toEqual(own);
    expect(suggestNext([latest, withFriend(between, t(-1, 0)), first], 1)?.conditions).toMatchObject({ grind: 17, waterTemp: 90 });
  });

  it('上げ下げの見込みが同点になる抽出でも、評価の並び順で提案は変わらない', () => {
    const previous = withFriend(withFriend(brew(1, t(0, 1), { ...fiveCups, pours: [] }), t(1, 0)), t(-1, 0), 3);
    const [self, thick, thin] = [{ personId: SELF_ID, taste: t(0, 0) }, { personId: 2, taste: t(1, 1) }, { personId: 3, taste: t(-1, -1) }]
      .map((rating) => ({ ...rating, notes: '' }));
    const orders = [[self, thick, thin], [self, thin, thick], [thick, self, thin], [thick, thin, self], [thin, self, thick], [thin, thick, self]];
    const latest = brew(2, t(0, 0), fiveCups);
    const results = orders.map((tastes) => suggestNext([{ ...latest, tastes }, previous], 1));
    for (const result of results) expect(result).toEqual(results[0]);
    expect(results[0]?.conditions).toEqual({ beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 89 });
  });

  it('自分の味わいが未記録なら、ゲストの味わいがあっても提案は出ない', () => {
    expect(suggestNext([withFriend(brew(1, null), t(1, 0))], 1)).toBeNull();
  });
});

describe('淹れ続ける', () => {
  /** 提案が変える所。 */
  const changed = ({ kind, change }: Suggestion) => (kind === 'keep' ? 'keep' : change.pour ? 'pour' : change.moves[0].field);

  /** 外れた評価のうち、挽き目から直すもの（残りの 2 つは、挽き目や湯温では酸味・苦味か濃さの片方が悪くなる）。 */
  const grindFirst = [t(0, -1), t(0, 1), t(1, 1), t(-1, -1), t(1, 0), t(-1, 0)];

  it.each([false, true])('同じ外れた評価が続くと、挽き目から変え、そのあと湯温も変える（プリセット %s）', (presetSelected) => {
    for (const taste of grindFirst) {
      const order = keepBrewing(() => taste, 12, presetSelected).map(changed);
      expect(order[0]).toBe('grind');
      expect(order).toContain('waterTemp');
    }
  });

  it.each([false, true])('ちょうどよい杯が何杯続いたあとでも、一度外れたら挽き目を変える（プリセット %s）', (presetSelected) => {
    const followed: Brew[] = [];
    keepBrewing(() => t(0, 0), 101, presetSelected, undefined, followed);
    // 提案に従った抽出と、初めの淹れ方を続けた抽出。
    const unchanged = followed.map((_, i) => ({ ...followed[0], startedAt: i }));
    for (const brews of [followed, unchanged]) {
      for (const cups of [0, 1, 3, 6, 10, 30, 100]) {
        for (const taste of grindFirst) {
          const off = { ...brews[cups], tastes: [{ personId: SELF_ID, taste, notes: '' }] };
          expect(changed(suggestNext([...brews.slice(0, cups), off], 1, presetSelected)!)).toBe('grind');
        }
      }
    }
  });

  const late = (pour: Pour) => ({ ...pour, start: pour.start && pour.start + 5, end: pour.end! + 5 });

  it.each([
    ['予定どおり', (pours: Pour[]) => pours],
    ['最後の注ぎ終わりが 5 秒遅い', (pours: Pour[]) => pours.map((p, i) => (i === pours.length - 1 ? { ...p, end: p.end! + 5 } : p))],
    ['すべての投目が 5 秒遅い', (pours: Pour[]) => pours.map(late)],
    ['1 投だけ', (pours: Pour[]) => pours.slice(0, 1)],
    ['投目の記録なし', () => []],
  ])('どの向きに外れ続けても、同じ変更を続けて提案しない（記録が%s）', (_, record) => {
    for (const taste of offTastes) {
      const steps = keepBrewing(() => taste, 12, true, record);
      steps.slice(1).forEach((s, i) => {
        if (s.kind === 'adjust') expect(s).not.toEqual(steps[i]);
        // 濃さだけが外れ続けるときは、8 杯目まで毎回条件が変わる。
        if (taste.bias === 0 && i < 7) expect(s.conditions).not.toEqual(steps[i].conditions);
      });
    }
  });

  it('注ぎ方は変えず、予定も持たない', () => {
    // 豆量・挽き目・湯温が未入力で濃ければ、注ぎ方を変えられる場合は、注ぎ方の提案になる。
    const cup = brew(1, t(1, 0), { ...fiveCups, beanWeight: null, grind: null, waterTemp: null });
    expect(suggestNext([cup], 1)?.plan).toBeDefined();
    const s = suggestNext([cup], 1, true)!;
    expect(s.plan).toBeUndefined();
    expect(s.change.pour).toBeUndefined();
    expect(s.conditions).not.toEqual({ beanWeight: null, waterWeight: 300, grind: null, waterTemp: null });
  });

  it('普通が続くと、外れた評価が先にあっても、数杯で同じ条件に落ち着く', () => {
    for (const first of [[t(-1, -1), t(-1, 0)], [t(1, 1)], [t(0, -1), t(1, 0), t(-1, 1)]]) {
      const kinds = keepBrewing((i) => first[i] ?? t(0, 0), 20, true).map(({ kind }) => kind);
      expect(kinds.slice(12).every((kind) => kind === 'keep')).toBe(true);
    }
  });

  it.each([1.2, -1.2])('濃さが好みから %d ずれた人にも、ちょうどよい杯が出る', (offset) => {
    // 挽き目・湯温・豆と湯の比を変えると、アプリの初めの仮定のとおりに濃さが変わる飲み手。
    const tastes: Taste[] = [];
    keepBrewing((_, recipe) => {
      const ratio = Math.log((recipe.beanWeight! / recipe.waterWeight!) / (fiveCups.beanWeight / fiveCups.waterWeight)) / 0.03;
      const value = offset - 0.45 * (recipe.grind! - fiveCups.grind) + 0.25 * (recipe.waterTemp! - fiveCups.waterTemp) + 0.38 * ratio;
      const taste = t(value > 0.5 ? 1 : value < -0.5 ? -1 : 0, 0);
      tastes.push(taste);
      return taste;
    }, 8, true);
    expect(tastes.map(({ strength }) => strength)).toContain(0);
  });
});

describe('どんな条件と評価でも', () => {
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
  const keys = ['beanWeight', 'waterWeight', 'grind', 'waterTemp'] as const;

  it('変える所は多くて 1 か所で、値はダイヤルの範囲と目盛りに収まる', () => {
    for (const recipe of recipes) {
      for (const taste of allTastes) {
        // 投数の違う抽出と、ゲストが 2 人いる抽出を前に置く。
        const brews = [
          brew(1, t(1, 1), { ...fiveCups, pours: pourSets[1] }),
          withFriend(withFriend(brew(2, null, recipe), t(-1, 0)), t(0, 1), 3),
          withFriend(brew(3, taste, recipe), t(1, -1)),
        ];
        for (const presetSelected of [false, true]) {
          const s = suggestNext(brews, 1, presetSelected)!;
          if (presetSelected) expect(s.plan ?? s.change.pour).toBeUndefined();
          const changed = keys.filter((key) => s.conditions[key] !== recipe[key]);
          expect(changed.length).toBeLessThanOrEqual(1);
          for (const key of changed) {
            const value = s.conditions[key]!;
            const { min, max, step } = dialSpecs[key];
            expect(value).toBeGreaterThanOrEqual(min);
            expect(value).toBeLessThanOrEqual(max);
            expect(Number.isInteger(Number((value / step).toPrecision(12)))).toBe(true);
          }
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
  it('満足して止まらず、味が崩れにくい所を 1 か所だけ少し変えて試す', () => {
    expect(suggestNext([brew(1, t(0, 0), fiveCups)], 1)).toMatchObject({
      kind: 'adjust', conditions: { beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 89 },
      change: { text: '湯温を 1 ℃ 下げます', basis: '前回はちょうどよかった', applied: true },
    });
  });
  it.each([false, true])('ちょうどよいままなら、湯温を 6 回まで試して落ち着き、250 杯続いても一度も変えない（プリセット %s）', (presetSelected) => {
    const steps = keepBrewing(() => t(0, 0), 250, presetSelected);
    const settled = steps.findIndex(({ kind }) => kind === 'keep');
    expect(settled).toBeGreaterThan(1);
    expect(settled).toBeLessThanOrEqual(6);
    expect(steps.slice(settled).every(({ kind }) => kind === 'keep')).toBe(true);
    const { waterTemp, ...rest } = steps[steps.length - 1].conditions;
    expect(rest).toEqual({ beanWeight: 18, waterWeight: 300, grind: 18 });
    expect(Math.abs(waterTemp! - 90)).toBeLessThanOrEqual(6);
  });
  it('変えられる数字がなければ、同じ条件を続ける', () => {
    expect(suggestNext([brew(1, t(0, 0), empty)], 1)).toEqual({
      kind: 'keep', conditions: empty, change: { text: 'この条件を続けます', basis: '前回はちょうどよかった', applied: true, moves: [] },
    });
  });
});

describe('本人の二軸に合わせた次の一杯', () => {
  it('濃くて苦いなら一つの操作で両軸を近づける。豆なしは豆なしの記録だけを見る', () => {
    const latest = brew(2, t(1, 1), { beanId: null });
    const expected = suggestNext([latest], null);
    expect(expected?.conditions).toEqual({ beanWeight: 15, waterWeight: 250, grind: 11, waterTemp: 92 });
    expect(suggestNext([brew(3, t(0, 0)), latest, brew(1, t(-1, -1), { grind: 11 })], null)).toEqual(expected);
  });

  it.each([1, -1])('濃さがちょうどよく偏り %i なら、注ぎ方の記録があっても、挽き目を 1 クリックだけ変える', (bias) => {
    const s = suggestNext([brew(1, t(0, bias), fiveCups)], 1);
    expect(s?.conditions).toEqual({ beanWeight: 18, waterWeight: 300, grind: 18 + bias, waterTemp: 90 });
    expect(s?.plan).toBeUndefined();
  });

  it('挽き目と湯温が未入力で、薄くて苦いか濃くて酸っぱければ、豆と湯の比を変える', () => {
    expect(suggestNext([brew(1, t(-1, 1), { beanWeight: 12, waterWeight: 192, grind: null, waterTemp: null })], 1)?.conditions)
      .toEqual({ beanWeight: 12.5, waterWeight: 192, grind: null, waterTemp: null });
    expect(suggestNext([brew(1, t(1, -1), { beanWeight: 20, waterWeight: 200, grind: null, waterTemp: null })], 1)?.conditions)
      .toEqual({ beanWeight: 19.5, waterWeight: 200, grind: null, waterTemp: null });
  });

  it('目盛りの間からは動かす量だけ隣の目盛りに合わせる', () => {
    const water = brew(1, t(1, 0), { beanWeight: null, waterWeight: 192, grind: null, waterTemp: null });
    expect(suggestNext([water], 1)?.conditions).toEqual({ beanWeight: null, waterWeight: 195, grind: null, waterTemp: null });
    const beans = brew(1, t(1, -1), { beanWeight: 12.4, waterWeight: 192, grind: null, waterTemp: null });
    expect(suggestNext([beans], 1)?.conditions).toEqual({ beanWeight: 12, waterWeight: 192, grind: null, waterTemp: null });
  });

  it.each([[192, 195, 190], [300, 305, 295]])('湯量だけの記録が %i g なら、濃ければ %i g に増やし、薄ければ %i g に減らす', (from, thick, thin) => {
    for (const [strength, waterWeight] of [[1, thick], [-1, thin]]) {
      expect(suggestNext([brew(1, t(strength, 0), { ...empty, waterWeight: from })], 1)?.conditions).toEqual({ ...empty, waterWeight });
    }
  });

  it('粗くしても苦いままなら、もう 1 クリック粗くする', () => {
    const first = brew(1, t(0, 1));
    expect(suggestNext([first], 1)?.conditions).toMatchObject({ grind: 11, waterTemp: 92 });
    const second = brew(2, t(0, 1), { grind: 11 });
    expect(suggestNext([second, first], 1)?.conditions).toEqual({ beanWeight: 15, waterWeight: 250, grind: 12, waterTemp: 92 });
  });

  it('2 か所を同時に変えて行き過ぎたら、前の淹れ方との間へ戻す', () => {
    const first = brew(1, t(-1, -1));
    const second = brew(2, t(1, 0), { grind: 9, waterTemp: 90 });
    expect(suggestNext([second, first], 1)?.conditions).toEqual({ beanWeight: 15, waterWeight: 250, grind: 9, waterTemp: 91 });
  });

  it('同じ時刻の抽出があっても、条件と味わいを前回の抽出（latestBrew）の 1 件から取る', () => {
    const latest = brew(5, t(0, 1), { grind: 20 });
    const twin = brew(5, t(-1, -1), { grind: 30, waterTemp: 80 });
    for (const brews of [[latest, twin], [twin, latest]]) {
      const source = latestBrew(brews)!;
      const suggested = suggestNext(brews, 1);
      expect(suggested?.change.basis).toBe(source === latest ? '前回は苦かった' : '前回は薄くて酸っぱかった');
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
    const latest = brew(3, t(1, 0));
    const previous = brew(1, t(1, -1), { grind: 11, waterTemp: 91 });
    const learned = suggestNext([latest, previous], 1);
    expect(learned?.conditions).toMatchObject({ beanWeight: 14.5, grind: 10, waterTemp: 92 });
    expect(suggestNext([latest], 1)?.conditions).toMatchObject({ beanWeight: 15, grind: 11, waterTemp: 92 });
    expect(suggestNext([latest, previous, brew(2, null), brew(4, t(1, 1), { beanId: 2 })], 1)).toEqual(learned);
  });

  it.each([
    [{ beanWeight: 12.4, waterWeight: 192 }], [{ beanWeight: 12.3, waterWeight: 197 }], [{ beanWeight: 15, waterWeight: 250 }], [{ beanWeight: 1, waterWeight: 3 }],
  ])('変更後の豆量は 0.5 g、湯量は 5 g の目盛りに乗り、変更として出す値は元と違い、動く量に端数が出ない（%j）', (over) => {
    for (const strength of [-1, 0, 1]) {
      for (const bias of [-1, 0, 1]) {
        const s = suggestNext([brew(1, t(strength, bias), over)], 1)!;
        const { beanWeight, waterWeight } = s.conditions;
        if (waterWeight !== over.waterWeight) expect(waterWeight! % 5).toBe(0);
        if (beanWeight !== over.beanWeight) expect((beanWeight! * 2) % 1).toBe(0);
        const base: Record<string, number> = over;
        for (const m of s.change.moves) {
          const key = m.field as 'beanWeight' | 'waterWeight';
          if (key !== 'beanWeight' && key !== 'waterWeight') continue;
          // 表示の量・向き・反映される値が一致し、同じ値への変更は出ない。
          expect(m.amount).toBeGreaterThan(0);
          expect(m.amount).toBe(Number(m.amount.toFixed(1)));
          expect(base[key] + (m.direction === 'up' ? m.amount : -m.amount)).toBeCloseTo(s.conditions[key]!);
          const word = key === 'beanWeight' ? '豆量' : '湯量';
          expect(s.change.text.startsWith(`${word}を ${m.amount} g ${m.direction === 'up' ? '増やし' : '減らし'}`)).toBe(true);
        }
      }
    }
  });

  it('全マスで数値と方向と反映内容が一致し、元の記録は変わらない', () => {
    for (const strength of [-1, 0, 1]) {
      for (const bias of [-1, 0, 1]) {
        const latest = brew(1, t(strength, bias));
        const s = suggestNext([latest], 1)!;
        const expected = { beanWeight: 15, waterWeight: 250, grind: 10, waterTemp: 92 };
        for (const m of s.change.moves) {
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
    expect(suggestNext([brew(1, t(0, -1), empty)], 1)).toMatchObject({
      conditions: empty, change: { applied: false, text: '挽き目を 1 クリック細かくしてください' },
    });
    expect(suggestNext([brew(1, t(1, 0), empty)], 1)?.change.text).toBe('湯量を 5 g 増やしてください');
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
    const suggested = suggestNext([brew(1, t(0, 1), { grind: null, waterTemp: null, pours })], 1);
    expect(suggested?.plan?.map((p) => p.water)).toEqual([55, 100, 155, 205, 250]);
    expect(suggested?.change.text).toBe('1 投目を 55 g に増やし、5 投目を減らします');
  });

  it('実績をもとに時間や配分を調整する。未入力の実績からは調整しない', () => {
    const pours = [50, 100, 150, 200, 250].map((water, i) => ({ start: i * 45, end: i * 45 + 20, water }));
    const s = suggestNext([brew(1, t(1, 0), { beanWeight: null, grind: null, waterTemp: null, pours })], 1);
    expect(s?.plan?.at(-1)).toEqual({ start: 160, end: 180, water: 250 });
    expect(s?.change.text).toBe('注ぎ終わりを 3 分 0 秒 に早めます');
    const missing = brew(1, t(0, 1), { grind: null, pours: [{ start: 0, end: 200, water: null }] });
    expect(suggestNext([missing], 1)?.plan).toBeUndefined();
    expect(pours[0].water).toBe(50);
  });
});

describe('モデル', () => {
  /** 連立一次方程式 a·z = b を解く（a は正定値）。 */
  function solve(a: number[][], b: number[]) {
    const rows = a.map((row, i) => [...row, b[i]]);
    rows.forEach((pivot, i) => {
      for (const row of rows.slice(i + 1)) {
        const factor = row[i] / pivot[i];
        row.forEach((v, j) => (row[j] = v - factor * pivot[j]));
      }
    });
    const z = b.map(() => 0);
    for (let i = z.length - 1; i >= 0; i -= 1) {
      z[i] = (rows[i][z.length] - rows[i].slice(i + 1, -1).reduce((sum, v, j) => sum + v * z[i + 1 + j], 0)) / rows[i][i];
    }
    return z;
  }
  const dot = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0);
  const sample = (tastes: [number, Taste][], over: Partial<Sample> = {}): Sample => {
    const recipe = { ...fiveCups, ...over };
    return { ...recipe, curve: pourCurve(recipe.pours, recipe.waterWeight), tastes: tastes.map(([personId, taste]) => ({ personId, taste, notes: '' })) };
  };

  const unrecorded = fivePours.map((p) => ({ ...p, water: null }));

  it.each([
    ['投数が違う', { pours: unrecorded }, { pours: unrecorded.slice(0, 1) }],
    ['挽き目の入力の有無が違う', {}, { grind: null }],
    ['注ぎ方の入力の有無が違う', {}, { pours: unrecorded }],
  ])('前回と%s抽出からは学ばない', (_, last, other) => {
    const latest = sample([[SELF_ID, t(0, 1)]], last);
    const previous = sample([[SELF_ID, t(0, -1)]], { waterTemp: 91, ...other });
    expect(learn([previous, latest])(latest)).toEqual(learn([latest])(latest));
  });

  it('一杯ずつの更新は、全員の評価をまとめて解く正規分布の条件付き分布と一致する', () => {
    const slow = fivePours.map((p, i) => ({ ...p, start: i * 36, end: i * 36 + 12, water: i ? p.water : 75 }));
    const history = [
      sample([[1, t(1, -1)], [2, t(0, 1)]], { grind: 20, pours: slow }),
      sample([[2, t(-1, -1)], [3, t(1, 1)]], { waterTemp: 93, beanWeight: 17 }),
      sample([[1, t(0, 1)]], { grind: 16, waterWeight: 290, pours: planPours(fivePours, 300, 290) as typeof fivePours }),
      sample([[3, t(0, 0)], [1, t(-1, 0)], [2, t(-1, 1)]]),
    ];
    const last = history[history.length - 1];
    const x = (s: Sample) => [
      s.grind! - last.grind!,
      s.waterTemp! - last.waterTemp!,
      Math.log(s.curve!.seconds / last.curve!.seconds) / 0.1,
      (s.curve!.segments[0].water - last.curve!.segments[0].water) / 0.025,
      (Math.log(s.beanWeight! / last.beanWeight!) - Math.log(s.waterWeight! / last.waterWeight!)) / 0.03,
    ];
    const ratings = history.flatMap((s, at) => s.tastes.map(({ personId, taste }) => ({ at, personId, taste, x: x(s) })));
    type Point = { at: number; personId: number; x: number[] }
    // 効き目の分 + 0.97 の「杯の差」乗 ×（カップの分 + 同じ人なら人の分）
    const covariance = (a: Point, b: Point) =>
      dot(a.x, b.x) / 5 + 0.97 ** Math.abs(a.at - b.at) * (1 / 2 + (a.personId === b.personId ? 1 / 2 : 0));
    const k = ratings.map((a, i) => ratings.map((b, j) => covariance(a, b) + (i === j ? 1 / 3 : 0)));
    const usual = { strength: [-0.3, 0.25, 0.4, 0, 0.38], bias: [-0.4, 0.2, 0.2, -0.4, -0.09] };

    const predict = learn(history);
    for (const recipe of [last, history[0], sample([], { grind: 17 }), sample([], { waterTemp: 91 })]) {
      const next = { at: history.length, personId: SELF_ID, x: x(recipe) };
      const cross = ratings.map((r) => covariance(next, r));
      const predicted = predict(recipe);
      for (const axis of ['strength', 'bias'] as const) {
        const residual = ratings.map((r) => r.taste[axis] - dot(usual[axis], r.x));
        expect(predicted[axis]).toBeCloseTo(dot(usual[axis], next.x) + dot(cross, solve(k, residual)), 9);
      }
      expect(predicted.variance).toBeCloseTo(covariance(next, next) - dot(cross, solve(k, cross)), 9);
    }
  });

  it('同じ淹れ方を続けると、最新の一杯の重みは小さくなって約 0.33 に落ち着き、分散は初めの値を越えない', () => {
    // それまでが普通で最新だけが 1 なら、見込みは最新の一杯の重みに、戻す割合を掛けた値。
    const latest = Array.from({ length: 60 }, (_, n) => {
      const history = [...Array.from({ length: n }, () => sample([[SELF_ID, t(0, 0)]])), sample([[SELF_ID, t(0, 1)]])];
      return learn(history)(history[n]);
    });
    const weights = latest.map(({ bias }) => bias / 0.97);
    expect(weights[0]).toBeCloseTo(0.75);
    expect(weights[1]).toBeCloseTo(0.47);
    weights.slice(1, 10).forEach((w, i) => expect(w).toBeLessThan(weights[i]));
    expect(weights[59]).toBeCloseTo(0.33);
    // 本人が前回の淹れ方を飲むときの初めの分散は、カップの味と人ごとの差の和で 1。
    for (const { variance } of latest) expect(variance).toBeLessThanOrEqual(1);
  });
});
