import { SELF_ID } from '@/domain/people';
import type { Brew, Taste } from '@/domain/types';
import { latestBrew } from './defaults';
import { pastTaste, suggestNext } from './suggest';

/** ゲストの味わいも加えた抽出。 */
const withFriend = (own: Brew, taste: Taste): Brew => ({ ...own, tastes: [...own.tastes, { personId: 2, taste, notes: '' }] });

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
  it('提案に影響しない（ゲストの味わいだけが違う 2 つの並びで同じ提案）', () => {
    const hist = (guestTaste: ReturnType<typeof t>) => [
      withFriend(brew(1, t(1, 0), { waterWeight: 230 }), guestTaste),
      brew(2, t(0, 0), { waterWeight: 260 }),
      withFriend(brew(3, t(1, -1), { waterWeight: 240 }), guestTaste),
    ];
    expect(suggestNext(hist(t(-1, 1)), 1)).toEqual(suggestNext(hist(t(1, -1)), 1));
  });
  it('自分の味わいが未記録なら、ゲストの味わいがあっても提案は出ない', () => {
    expect(suggestNext([withFriend(brew(1, null), t(1, 0))], 1)).toBeNull();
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

describe('この条件を続ける', () => {
  it('両軸 0 なら条件を変えず keep', () => {
    const s = suggestNext([brew(1, t(0, 0), { grind: 7 })], 1);
    expect(s).toMatchObject({ kind: 'keep', changes: [{ change: 'この条件を続けます', basis: '前回はちょうどよかった' }] });
    expect(s?.conditions).toEqual({ beanWeight: 15, waterWeight: 250, grind: 7, waterTemp: 92 });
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

  it.each([1, -1])('濃さが好みで偏り %i なら、挽き目を変えた分を湯温で補う', (bias) => {
    const s = suggestNext([brew(1, t(0, bias))], 1);
    expect(s?.conditions).toEqual({ beanWeight: 15, waterWeight: 250, grind: 10 + bias, waterTemp: 92 + bias });
    expect(s?.changes.map((c) => c.moves[0].field)).toEqual(['grind', 'waterTemp']);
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

  it('粗くして 1 ℃ 上げても苦いままなら、次は湯温を変えずにもう 1 クリック粗くする', () => {
    const first = brew(1, t(0, 1));
    expect(suggestNext([first], 1)?.conditions).toMatchObject({ grind: 11, waterTemp: 93 });
    const second = brew(2, t(0, 1), { grind: 11, waterTemp: 93 });
    expect(suggestNext([second, first], 1)?.conditions).toEqual({ beanWeight: 15, waterWeight: 250, grind: 12, waterTemp: 93 });
  });

  it('湯温を上げて薄く酸っぱくなった記録や、下げて濃く苦くなった記録が 1 組あっても、逆の効果とはみなさない', () => {
    const thin = suggestNext([brew(2, t(-1, -1), { grind: 11, waterTemp: 93 }), brew(1, t(1, 1))], 1);
    expect(thin?.conditions.waterTemp).toBeGreaterThanOrEqual(93);
    const thick = suggestNext([brew(2, t(1, 1), { grind: 9, waterTemp: 91 }), brew(1, t(-1, -1))], 1);
    expect(thick?.conditions.waterTemp).toBeLessThanOrEqual(91);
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

  it('同時調整の実績からも学ぶ。未評価の記録、ゲスト、他の豆は混ぜない', () => {
    const latest = brew(3, t(0, 1));
    const previous = brew(1, t(0, 1), { grind: 9, waterTemp: 91 });
    const learned = suggestNext([latest, previous], 1);
    expect(learned?.kind).toBe('adjust');
    expect(learned?.conditions).not.toEqual(suggestNext([latest], 1)?.conditions);
    expect(suggestNext([latest, previous, withFriend(brew(2, null), t(0, 0)), brew(4, t(1, 1), { beanId: 2 })], 1)).toEqual(learned);
  });

  it('累計がどちらも未入力でも、投数が違う 2 杯の差からは学ばない', () => {
    const pours = Array.from({ length: 5 }, (_, i) => ({ start: i * 30, end: i * 30 + 15, water: null }));
    const latest = brew(2, t(0, 1), { pours });
    const previous = brew(1, t(0, 1), { grind: 9, waterTemp: 91, pours: pours.slice(0, 1) });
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

  it('ミルがなければ、挽き目の値がある抽出でも挽き目を動かさず、ほかの条件で提案する', () => {
    for (const strength of [-1, 0, 1]) {
      for (const bias of [-1, 1]) {
        const s = suggestNext([brew(1, t(strength, bias))], 1, undefined, true)!;
        expect(s.conditions.grind).toBe(10);
        expect(s.changes.flatMap(({ moves }) => moves.map(({ field }) => field))).not.toContain('grind');
        expect(s.changes.length).toBeGreaterThan(0);
      }
    }
    expect(suggestNext([brew(1, t(0, -1))], 1)?.conditions.grind).not.toBe(10);
  });

  it('未入力は埋めない。反映できる値がなければ手元の操作を示す', () => {
    const empty = { beanWeight: null, waterWeight: null, grind: null, waterTemp: null };
    expect(suggestNext([brew(1, t(0, -1), empty)], 1)).toMatchObject({
      conditions: empty, changes: [{ applied: false, change: '挽き目を 1 クリック細かくしてください' }],
    });
    expect(suggestNext([brew(1, t(1, 0), empty)], 1)?.changes[0].change).toBe('湯量を 5 g 増やしてください');
    // ミルがなければ、挽き目は示さない
    expect(suggestNext([brew(1, t(0, -1), empty)], 1, undefined, true)).toBeNull();
    expect(suggestNext([brew(1, t(1, -1), empty)], 1, undefined, true)?.changes[0].change).toBe('湯量を 5 g 増やしてください');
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
