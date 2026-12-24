import { SELF_ID } from '@/domain/people';
import type { Brew, Taste } from '@/domain/types';
import { pastTaste, SUGGEST, suggestNext, type Suggestion } from './suggest';

/** 一緒に飲んだ人の味わいも加えた抽出。 */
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
/** 「根拠、変える内容」の並び */
const text = (s: Suggestion | null) => s?.changes.map((c) => `${c.basis}、${c.change}`);
const t = (strength: number, bias: number): Taste => ({ strength, bias });
/** 味わいと湯量だけが違う記録を、並べた順に古い→新しいで作る。最後が最新。 */
const waterHistory = (points: [number, number][]) => points.map(([waterWeight, strength], index) => brew(index + 1, t(strength, 0), { waterWeight }));
/** 味わいと挽き目だけが違う記録を、並べた順に古い→新しいで作る。最後が最新。 */
const grindHistory = (points: [number | null, number][]) => points.map(([grind, bias], index) => brew(index + 1, t(0, bias), { grind }));

describe('定数', () => {
  it('提案の数値を固定する', () => {
    expect(SUGGEST).toEqual({
      minDistinctConditions: 3,
      minSlope: 0.05,
      waterStep: 15,
      grindStep: 1,
      tempStep: 1,
      maxWaterChange: 30,
      maxGrindChange: 3,
      minGrind: 0,
      minTemp: 1,
      maxTemp: 100,
    });
  });
});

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

describe('豆なし', () => {
  it('豆なしの抽出だけで提案が出る', () => {
    const s = suggestNext([brew(1, t(1, 0), { beanId: null })], null);
    expect(text(s)).toEqual(['前回は濃かった、湯量を 15 g 増やします']);
  });
  it('豆なしの提案に豆ありの抽出を混ぜない（豆ありに豆なしも混ぜない）', () => {
    const hist = [brew(1, t(0, 1), { beanId: null }), brew(2, t(1, 0), { beanId: 1 })];
    expect(text(suggestNext(hist, null))).toEqual(['前回は苦かった、挽き目を 1 クリック粗くし、湯温を 1 ℃ 下げます']);
    expect(text(suggestNext(hist, 1))).toEqual(['前回は濃かった、湯量を 15 g 増やします']);
    expect(suggestNext([brew(1, t(1, 0), { beanId: 1 })], null)).toBeNull();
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

describe('豆量・湯量が未入力', () => {
  it('湯量が未入力: 湯量の動きは量 15 で反映せず、条件の湯量は null のまま', () => {
    const s = suggestNext([brew(1, t(1, 0), { waterWeight: null, grind: null })], 1);
    expect(s?.conditions.waterWeight).toBeNull();
    expect(s?.changes).toEqual([{ change: '湯量を 15 g 増やしてください', basis: '前回は濃かった', applied: false, moves: [{ field: 'waterWeight', direction: 'up', amount: 15, applied: false, blocked: false }] }]);
    expect(text(suggestNext([brew(1, t(-1, 0), { waterWeight: null })], 1))).toEqual(['前回は薄かった、湯量を 15 g 減らしてください']);
  });
  it('湯量が未入力でも、挽き目の変更は反映される', () => {
    const s = suggestNext([brew(1, t(1, 1), { waterWeight: null })], 1);
    expect(s?.conditions).toMatchObject({ waterWeight: null, grind: 11, waterTemp: 91 });
    expect(s?.changes.map((c) => c.applied)).toEqual([false, true]);
  });
  it('豆量が未入力: 豆量以下の判定をせず、湯量を動かす', () => {
    const s = suggestNext([brew(1, t(-1, 0), { beanWeight: null, waterWeight: 25 })], 1);
    expect(s?.conditions.waterWeight).toBe(10);
    expect(text(s)).toEqual(['前回は薄かった、湯量を 15 g 減らします']);
  });
  it('豆量か湯量が未入力の記録は湯量比の当てはめの点に使わない', () => {
    // 未入力の記録を除くと湯量の種類は 2 つで、当てはめない
    const hist = [
      brew(1, t(1, 0), { waterWeight: 230 }),
      brew(2, t(0, 0), { waterWeight: 280, beanWeight: null }),
      brew(3, t(-1, 0), { waterWeight: null }),
      brew(4, t(1, 0), { waterWeight: 250 }),
    ];
    expect(text(suggestNext(hist, 1))).toEqual(['前回は濃かった、湯量を 15 g 増やします']);
    // 同じ点で両方が入っていれば当てはめる
    const full = hist.map((b) => ({ ...b, beanWeight: 15, waterWeight: b.waterWeight ?? 300 }));
    expect(suggestNext(full, 1)?.changes[0].basis).toBe('これまでの記録から');
  });
  it('最新の豆量が未入力なら当てはめを使わない', () => {
    const hist = waterHistory([[280, 0], [300, -1], [230, 1], [250, 1]]);
    hist[3] = { ...hist[3], beanWeight: null };
    expect(text(suggestNext(hist, 1))).toEqual(['前回は濃かった、湯量を 15 g 増やします']);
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

describe('記録が少ない段階（1 件から出る）', () => {
  it('濃い → 湯量を 15 g 増やす', () => {
    const s = suggestNext([brew(1, t(1, 0))], 1);
    expect(s?.kind).toBe('adjust');
    expect(s?.conditions.waterWeight).toBe(265);
    expect(s?.conditions.grind).toBe(10);
    expect(text(s)).toEqual(['前回は濃かった、湯量を 15 g 増やします']);
  });
  it('薄い → 湯量を 15 g 減らす', () => {
    const s = suggestNext([brew(1, t(-1, 0))], 1);
    expect(s?.conditions.waterWeight).toBe(235);
    expect(text(s)).toEqual(['前回は薄かった、湯量を 15 g 減らします']);
  });
  it('酸味 → 挽き目を 1 クリック細かく（数値を下げる）、湯温を 1 ℃ 上げる', () => {
    const s = suggestNext([brew(1, t(0, -1))], 1);
    expect(s?.conditions).toMatchObject({ grind: 9, waterTemp: 93, waterWeight: 250 });
    expect(text(s)).toEqual(['前回は酸っぱかった、挽き目を 1 クリック細かくし、湯温を 1 ℃ 上げます']);
  });
  it('苦味 → 挽き目を 1 クリック粗く（数値を上げる）、湯温を 1 ℃ 下げる', () => {
    const s = suggestNext([brew(1, t(0, 1))], 1);
    expect(s?.conditions).toMatchObject({ grind: 11, waterTemp: 91 });
    expect(text(s)).toEqual(['前回は苦かった、挽き目を 1 クリック粗くし、湯温を 1 ℃ 下げます']);
  });
  it('両軸が外れていれば両方動かす', () => {
    const s = suggestNext([brew(1, t(1, 1))], 1);
    expect(s?.conditions).toMatchObject({ waterWeight: 265, grind: 11, waterTemp: 91 });
    expect(text(s)).toEqual(['前回は濃かった、湯量を 15 g 増やします', '前回は苦かった、挽き目を 1 クリック粗くし、湯温を 1 ℃ 下げます']);
  });
  it('最新の抽出だけを見る（開始時刻の順で、入力の順ではない）', () => {
    const s = suggestNext([brew(9, t(0, 1)), brew(2, t(-1, 0))], 1);
    expect(s?.conditions.grind).toBe(11);
  });
  it('未記録の味わいの抽出は無視する（最新が記録済みなら使える）', () => {
    const s = suggestNext([brew(1, null), brew(2, t(1, 0))], 1);
    expect(s?.conditions.waterWeight).toBe(265);
  });
});

describe('挽き目・湯温が未設定、または動かせない場合', () => {
  it('挽き目が null なら挽き目は動かさず、言葉で促す（湯量は動く）', () => {
    const s = suggestNext([brew(1, t(1, -1), { grind: null, waterTemp: null })], 1);
    expect(s?.conditions).toMatchObject({ waterWeight: 265, grind: null, waterTemp: null });
    expect(text(s)).toEqual(['前回は濃かった、湯量を 15 g 増やします', '前回は酸っぱかった、挽き目を 1 クリック細かくしてください']);
  });
  it('湯温が null なら挽き目だけ動かす', () => {
    const s = suggestNext([brew(1, t(0, 1), { waterTemp: null })], 1);
    expect(s?.conditions).toMatchObject({ grind: 11, waterTemp: null });
    expect(text(s)).toEqual(['前回は苦かった、挽き目を 1 クリック粗くします']);
  });
  it('挽き目が下限なら細かくせず、その旨を伝える', () => {
    const s = suggestNext([brew(1, t(0, -1), { grind: 0 })], 1);
    expect(s?.conditions.grind).toBe(0);
    expect(text(s)).toEqual(['前回は酸っぱかった、挽き目はこれ以上細かくできません']);
  });
  it('湯温が上限なら酸味でも湯温は上げず、挽き目だけ動かす', () => {
    const s = suggestNext([brew(1, t(0, -1), { waterTemp: SUGGEST.maxTemp })], 1);
    expect(s?.conditions).toMatchObject({ grind: 9, waterTemp: SUGGEST.maxTemp });
    expect(text(s)).toEqual(['前回は酸っぱかった、挽き目を 1 クリック細かくします']);
  });
  it('湯温が下限なら苦味でも湯温は下げず、挽き目だけ動かす', () => {
    const s = suggestNext([brew(1, t(0, 1), { waterTemp: SUGGEST.minTemp })], 1);
    expect(s?.conditions).toMatchObject({ grind: 11, waterTemp: SUGGEST.minTemp });
    expect(text(s)).toEqual(['前回は苦かった、挽き目を 1 クリック粗くします']);
  });
  it('湯を減らすと豆量以下になるときは豆量を増やすよう促す', () => {
    const s = suggestNext([brew(1, t(-1, 0), { beanWeight: 15, waterWeight: 25 })], 1);
    expect(s?.conditions.waterWeight).toBe(25);
    expect(text(s)).toEqual(['前回は薄かった、豆量を増やしてください']);
  });
  it('豆量が未入力で、湯を減らすと 0 以下になるときは湯量を動かさず、動かせない印にする', () => {
    for (const waterWeight of [15, 10]) {
      const s = suggestNext([brew(1, t(-1, 0), { beanWeight: null, waterWeight })], 1);
      expect(s?.conditions.waterWeight).toBe(waterWeight);
      expect(s?.changes).toEqual([{ change: '湯量はこれ以上減らせません', basis: '前回は薄かった', applied: false, moves: [{ field: 'waterWeight', direction: 'down', amount: null, applied: false, blocked: true }] }]);
    }
  });
});

describe('当てはめ（条件の異なる記録が 3 件以上）', () => {
  it('濃い: 直線が 0 になる湯量まで増やす（上限内）', () => {
    // 湯量 230・250 で濃い、280 でちょうどいい、300 で薄い。0 になるのは約 274 g
    const s = suggestNext(waterHistory([[280, 0], [300, -1], [230, 1], [250, 1]]), 1);
    expect(s?.conditions.waterWeight).toBe(274);
    expect(text(s)).toEqual(['これまでの記録から、湯量を 24 g 増やします']);
  });
  it('薄い: 直線が 0 になる湯量まで減らす（上限内）', () => {
    const s = suggestNext(waterHistory([[235, 1], [250, 0], [270, -1]]), 1);
    expect(s?.conditions.waterWeight).toBe(252);
    expect(text(s)).toEqual(['これまでの記録から、湯量を 18 g 減らします']);
  });
  it('湯量の 1 回の動きは上限の 30 g まで', () => {
    // 0 になる湯量は約 425 g で遠い
    const s = suggestNext(waterHistory([[150, 1], [200, 1], [400, 0], [250, 1]]), 1);
    expect(s?.conditions.waterWeight).toBe(250 + SUGGEST.maxWaterChange);
    expect(text(s)).toEqual(['これまでの記録から、湯量を 30 g 増やします']);
  });
  it('酸味: 直線が 0 になる挽き目まで細かくする（上限内）', () => {
    const s = suggestNext(grindHistory([[8, 1], [10, 0], [12, -1]]), 1);
    expect(s?.conditions).toMatchObject({ grind: 10, waterTemp: 93 });
    expect(text(s)).toEqual(['これまでの記録から、挽き目を 2 クリック細かくし、湯温を 1 ℃ 上げます']);
  });
  it('苦味: 挽き目の 1 回の動きは上限の 3 クリックまで', () => {
    // 0 になる挽き目は約 21 で遠い
    const s = suggestNext(grindHistory([[6, 1], [20, 0], [10, 1]]), 1);
    expect(s?.conditions.grind).toBe(10 + SUGGEST.maxGrindChange);
    expect(text(s)).toEqual(['これまでの記録から、挽き目を 3 クリック粗くし、湯温を 1 ℃ 下げます']);
  });
  it('挽き目が null の記録は当てはめの点から外す', () => {
    const s = suggestNext(grindHistory([[6, 1], [null, -1], [20, 0], [10, 1]]), 1);
    expect(s?.conditions.grind).toBe(10 + SUGGEST.maxGrindChange);
    expect(s?.changes[0].basis).toBe('これまでの記録から');
  });
  it('未記録の味わいは当てはめに使わない', () => {
    const hist = [
      brew(1, t(1, 0), { waterWeight: 240 }),
      brew(2, null, { waterWeight: 300 }),
      brew(3, t(1, 0), { waterWeight: 250 }),
    ];
    // 味わい付きは 2 条件だけなので当てはめず、少数記録方式
    expect(text(suggestNext(hist, 1))).toEqual(['前回は濃かった、湯量を 15 g 増やします']);
  });
});

describe('当てはめを使わず少数記録の方式に戻る', () => {
  const fewRecords = ['前回は濃かった、湯量を 15 g 増やします'];
  it('条件がすべて同じ（横軸のばらつき 0）', () => {
    const s = suggestNext([brew(1, t(1, 1)), brew(2, t(1, 1)), brew(3, t(1, 1))], 1);
    expect(s?.conditions).toMatchObject({ waterWeight: 265, grind: 11 });
    expect(s?.changes.map((c) => c.basis)).toEqual(['前回は濃かった', '前回は苦かった']);
  });
  it('条件の値の種類が 3 未満', () => {
    expect(text(suggestNext(waterHistory([[240, 1], [250, 1], [250, 1]]), 1))).toEqual(fewRecords);
  });
  it('味わいの値がすべて同じ（傾き 0）', () => {
    expect(text(suggestNext(waterHistory([[225, 1], [240, 1], [250, 1]]), 1))).toEqual(fewRecords);
  });
  it('傾きの絶対値が下限未満', () => {
    // 傾きは約 −0.036（湯量比 1 あたり）
    expect(text(suggestNext(waterHistory([[150, 1], [600, 0], [250, 1]]), 1))).toEqual(fewRecords);
  });
  it('傾きの向きが逆（湯が増えるほど濃い）', () => {
    expect(text(suggestNext(waterHistory([[225, -1], [240, 0], [250, 1]]), 1))).toEqual(fewRecords);
  });
  it('傾きの向きが逆（挽き目が粗いほど苦い）', () => {
    expect(text(suggestNext(grindHistory([[8, -1], [9, 0], [10, 1]]), 1))).toEqual(['前回は苦かった、挽き目を 1 クリック粗くし、湯温を 1 ℃ 下げます']);
  });
  it('推定した値が現在値と同じで、動きが 0', () => {
    // 直線が 0 になるのはちょうど 250 g
    expect(text(suggestNext(waterHistory([[200, 1], [300, -1], [250, -1], [250, 1]]), 1))).toEqual(fewRecords);
  });
  it('動く向きが最新の味わいの向きと逆', () => {
    // 傾きは −0.1 で十分だが、直線が 0 になるのは約 240 g で、最新（270 g で濃い）より少ない
    const s = suggestNext(waterHistory([[150, 1], [180, 1], [210, -1], [240, -1], [270, 1]]), 1);
    expect(text(s)).toEqual(fewRecords);
    expect(s?.conditions.waterWeight).toBe(285);
  });
  it('最新の挽き目が未設定なら挽き目の当てはめは使わない', () => {
    const s = suggestNext(grindHistory([[6, 1], [20, 0], [null, 1]]), 1);
    expect(text(s)).toEqual(['前回は苦かった、挽き目を 1 クリック粗くしてください']);
  });
});

describe('すべての形', () => {
  const grinds = [null, 0, 10];
  const temps = [null, 100, 92];
  const settings = [{ grind: null, waterTemp: null }, { grind: 0, waterTemp: 100 }, { grind: 10, waterTemp: 92 }, { grind: 10, waterTemp: null }, { grind: null, waterTemp: 92 }];

  function check(hist: Brew[]) {
    const s = suggestNext(hist, 1);
    if (!s) throw new Error('提案がありません');
    const latest = hist.reduce((a, b) => (b.startedAt > a.startedAt ? b : a));
    const before = { beanWeight: latest.beanWeight, waterWeight: latest.waterWeight, grind: latest.grind, waterTemp: latest.waterTemp };
    expect(s.changes.length).toBeGreaterThan(0);
    for (const c of s.changes) {
      expect(c.change).not.toBe('');
      expect(c.basis).not.toBe('');
    }
    const changed = JSON.stringify(s.conditions) !== JSON.stringify(before);
    if (s.kind === 'keep') {
      expect(changed).toBe(false);
    } else {
      // 反映済みの変更が 1 つでもあれば条件が変わり、1 つもなければ変わらない
      expect(changed).toBe(s.changes.some((c) => c.applied));
    }
    return s;
  }

  const levels = [-1, 0, 1];
  for (const strength of levels) {
    for (const bias of levels) {
      it(`味わい 濃さ ${strength} / 偏り ${bias}（挽き目・湯温の設定違いすべて）`, () => {
        for (const setting of settings) {
          const s = check([brew(1, t(strength, bias), setting)]);
          expect(s.kind).toBe(strength === 0 && bias === 0 ? 'keep' : 'adjust');
          if (strength !== 0) expect(s.changes[0].applied).toBe(true);
        }
      });
    }
  }

  it('挽き目と湯温の組み合わせごとに、変更と条件の変化が合う', () => {
    for (const grind of grinds) {
      for (const waterTemp of temps) {
        for (const bias of [-1, 1]) {
          const s = check([brew(1, t(0, bias), { grind, waterTemp })]);
          expect(s.changes).toHaveLength(1);
          const c = s.changes[0];
          expect(c.applied).toBe(grind !== null && !(bias < 0 && grind === 0));
          expect(s.conditions.grind !== grind).toBe(c.applied);
        }
      }
    }
  });

  it('豆量を増やす案は反映されない', () => {
    const s = check([brew(1, t(-1, 0), { beanWeight: 15, waterWeight: 25 })]);
    expect(s.changes).toEqual([{ change: '豆量を増やしてください', basis: '前回は薄かった', applied: false, moves: [{ field: 'beanWeight', direction: 'up', amount: null, applied: false, blocked: false }] }]);
  });

  it('当てはめの経路でも、上限で止まる場合でも、変更と条件が合う', () => {
    expect(check(waterHistory([[150, 1], [200, 1], [400, 0], [250, 1]])).changes[0]).toEqual({ change: '湯量を 30 g 増やします', basis: 'これまでの記録から', applied: true, moves: [{ field: 'waterWeight', direction: 'up', amount: 30, applied: true, blocked: false }] });
    const grind = grindHistory([[6, 1], [20, 0], [10, 1]]);
    expect(check(grind).changes[0].applied).toBe(true);
    const grindNoSetting = grind.map((b) => ({ ...b, grind: null }));
    expect(check(grindNoSetting).changes[0].applied).toBe(false);
  });
});

describe('動く項目（画面が数字の近くに描く向きと量）', () => {
  /** 変更点ごとの動く項目を「項目 向き 量 反映/手元/不可」の短い形に */
  const moves = (s: Suggestion | null) => s?.changes.map((c) => c.moves.map((m) => `${m.field} ${m.direction} ${m.amount ?? '-'} ${m.blocked ? '不可' : m.applied ? '反映' : '手元'}`));

  it('湯量 ±15 g', () => {
    expect(moves(suggestNext([brew(1, t(1, 0))], 1))).toEqual([['waterWeight up 15 反映']]);
    expect(moves(suggestNext([brew(1, t(-1, 0))], 1))).toEqual([['waterWeight down 15 反映']]);
  });
  it('挽き目 ±1 クリックと湯温 ±1 ℃（挽き目は数値が小さいほど細かい）', () => {
    expect(moves(suggestNext([brew(1, t(0, -1))], 1))).toEqual([['grind down 1 反映', 'waterTemp up 1 反映']]);
    expect(moves(suggestNext([brew(1, t(0, 1))], 1))).toEqual([['grind up 1 反映', 'waterTemp down 1 反映']]);
  });
  it('湯温が未設定なら挽き目だけ', () => {
    expect(moves(suggestNext([brew(1, t(0, 1), { waterTemp: null })], 1))).toEqual([['grind up 1 反映']]);
  });
  it('両軸が外れていれば変更点ごとに並ぶ', () => {
    expect(moves(suggestNext([brew(1, t(1, -1))], 1))).toEqual([['waterWeight up 15 反映'], ['grind down 1 反映', 'waterTemp up 1 反映']]);
  });
  it('当てはめの上限（湯量 30 g、挽き目 3 クリック）', () => {
    expect(moves(suggestNext(waterHistory([[150, 1], [200, 1], [400, 0], [250, 1]]), 1))).toEqual([['waterWeight up 30 反映']]);
    expect(moves(suggestNext(grindHistory([[6, 1], [20, 0], [10, 1]]), 1))).toEqual([['grind up 3 反映', 'waterTemp down 1 反映']]);
  });
  it('挽き目が未設定: 向きと量を示し、反映しない', () => {
    expect(moves(suggestNext([brew(1, t(0, -1), { grind: null })], 1))).toEqual([['grind down 1 手元']]);
    expect(moves(suggestNext([brew(1, t(0, 1), { grind: null })], 1))).toEqual([['grind up 1 手元']]);
  });
  it('湯を減らすと豆量以下になる: 豆量を増やす向きだけを示す', () => {
    expect(moves(suggestNext([brew(1, t(-1, 0), { beanWeight: 15, waterWeight: 25 })], 1))).toEqual([['beanWeight up - 手元']]);
  });
  it('挽き目がこれ以上細かくできない: 動かせないことを示す', () => {
    expect(moves(suggestNext([brew(1, t(0, -1), { grind: 0 })], 1))).toEqual([['grind down - 不可']]);
  });
  it('両軸ちょうどいい: 動く項目はない', () => {
    expect(moves(suggestNext([brew(1, t(0, 0))], 1))).toEqual([[]]);
  });
  it('反映された動きの量は、条件の変化と一致する', () => {
    for (const strength of [-1, 0, 1]) {
      for (const bias of [-1, 0, 1]) {
        const latest = brew(1, t(strength, bias));
        const s = suggestNext([latest], 1);
        if (!s) throw new Error('提案がありません');
        for (const m of s.changes.flatMap((c) => c.moves).filter((m) => m.applied)) {
          const before = latest[m.field];
          const after = s.conditions[m.field];
          if (before === null || after === null || m.amount === null) throw new Error(`${m.field} の値がありません`);
          expect(after - before).toBe(m.direction === 'up' ? m.amount : -m.amount);
        }
      }
    }
  });
});
