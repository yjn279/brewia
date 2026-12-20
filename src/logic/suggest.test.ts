import type { Brew, Taste } from '@/domain/types';
import { SUGGEST, suggestNext, type Suggestion } from './suggest';

let seq = 0;
function brew(startedAt: number, taste: Taste | null, over: Partial<Brew> = {}): Brew {
  seq += 1;
  return {
    id: seq,
    beanId: 1,
    startedAt,
    durationSec: 150,
    laps: [],
    notes: '',
    taste,
    beanWeight: 15,
    waterWeight: 250,
    grind: 10,
    waterTemp: 92,
    pours: [],
    ...over,
  };
}
/** 「根拠、変える内容」の並び */
const text = (s: Suggestion | null) => s?.changes.map((c) => `${c.basis}、${c.change}`);
const t = (strength: number, bias: number): Taste => ({ strength, bias });

describe('定数', () => {
  it('提案の数値を固定する', () => {
    expect(SUGGEST).toEqual({
      minDistinctConditions: 3,
      minSlope: 0.05,
      waterStep: 10,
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
    expect(suggestNext([brew(1, t(2, 0)), brew(2, null)], 1)).toBeNull();
  });
  it('他の豆の記録は使わない', () => {
    expect(suggestNext([brew(1, t(2, 0), { beanId: 2 })], 1)).toBeNull();
  });
});

describe('この条件を続ける', () => {
  it('両軸 0 なら条件を変えず keep', () => {
    const s = suggestNext([brew(1, t(0, 0), { grind: 7 })], 1);
    expect(s).toMatchObject({ kind: 'keep', changes: [{ change: 'この条件を続けます', basis: '前回はちょうどよかった' }] });
    expect(s?.conditions).toEqual({ beanWeight: 15, waterWeight: 250, grind: 7, waterTemp: 92, pours: [] });
  });
});

describe('記録が少ない段階（1 件から出る）', () => {
  it('濃い → 湯量を増やす', () => {
    const s = suggestNext([brew(1, t(1, 0))], 1);
    expect(s?.kind).toBe('adjust');
    expect(s?.conditions.waterWeight).toBe(260);
    expect(s?.conditions.grind).toBe(10);
    expect(text(s)).toEqual(['前回は濃かった、湯量を 10 g 増やします']);
  });
  it('薄い → 湯量を減らす', () => {
    const s = suggestNext([brew(1, t(-2, 0))], 1);
    expect(s?.conditions.waterWeight).toBe(240);
    expect(text(s)).toEqual(['前回は薄かった、湯量を 10 g 減らします']);
  });
  it('酸味 → 挽き目を 1 目盛り細かく（数値を下げる）、湯温を上げる', () => {
    const s = suggestNext([brew(1, t(0, -1))], 1);
    expect(s?.conditions).toMatchObject({ grind: 9, waterTemp: 93, waterWeight: 250 });
    expect(text(s)).toEqual(['前回は酸味が強かった、挽き目を 1 目盛り細かくし、湯温を 1 ℃ 上げます']);
  });
  it('苦味 → 挽き目を 1 目盛り粗く（数値を上げる）、湯温を下げる', () => {
    const s = suggestNext([brew(1, t(0, 2))], 1);
    expect(s?.conditions).toMatchObject({ grind: 11, waterTemp: 91 });
    expect(text(s)).toEqual(['前回は苦味が強かった、挽き目を 1 目盛り粗くし、湯温を 1 ℃ 下げます']);
  });
  it('両軸が外れていれば両方動かす', () => {
    const s = suggestNext([brew(1, t(1, 1))], 1);
    expect(s?.conditions).toMatchObject({ waterWeight: 260, grind: 11, waterTemp: 91 });
    expect(text(s)).toEqual(['前回は濃かった、湯量を 10 g 増やします', '前回は苦味が強かった、挽き目を 1 目盛り粗くし、湯温を 1 ℃ 下げます']);
  });
  it('湯量を変えると注湯の手順の累計湯量も比例して直す', () => {
    const pours = [
      { time: 0, water: 50 },
      { time: 45, water: 250 },
    ];
    const s = suggestNext([brew(1, t(1, 0), { pours })], 1);
    expect(s?.conditions.pours).toEqual([
      { time: 0, water: 52 },
      { time: 45, water: 260 },
    ]);
    expect(pours[1].water).toBe(250);
  });
  it('最新の抽出だけを見る（開始時刻の順で、入力の順ではない）', () => {
    const s = suggestNext([brew(9, t(0, 1)), brew(2, t(-2, 0))], 1);
    expect(s?.conditions.grind).toBe(11);
  });
  it('未記録の味わいの抽出は無視する（最新が記録済みなら使える）', () => {
    const s = suggestNext([brew(1, null), brew(2, t(1, 0))], 1);
    expect(s?.conditions.waterWeight).toBe(260);
  });
});

describe('挽き目・湯温が未設定、または動かせない場合', () => {
  it('挽き目が null なら挽き目は動かさず、言葉で促す（湯量は動く）', () => {
    const s = suggestNext([brew(1, t(1, -1), { grind: null, waterTemp: null })], 1);
    expect(s?.conditions).toMatchObject({ waterWeight: 260, grind: null, waterTemp: null });
    expect(text(s)).toEqual(['前回は濃かった、湯量を 10 g 増やします', '前回は酸味が強かった、挽き目を 1 目盛り細かくしてください']);
  });
  it('湯温が null なら挽き目だけ動かす', () => {
    const s = suggestNext([brew(1, t(0, 1), { waterTemp: null })], 1);
    expect(s?.conditions).toMatchObject({ grind: 11, waterTemp: null });
    expect(text(s)).toEqual(['前回は苦味が強かった、挽き目を 1 目盛り粗くします']);
  });
  it('挽き目が下限なら細かくせず、その旨を伝える', () => {
    const s = suggestNext([brew(1, t(0, -1), { grind: 0 })], 1);
    expect(s?.conditions.grind).toBe(0);
    expect(text(s)).toEqual(['前回は酸味が強かった、挽き目はこれ以上細かくできません']);
  });
  it('湯温が範囲を外れるなら湯温は動かさない', () => {
    const s = suggestNext([brew(1, t(0, -1), { waterTemp: 100 })], 1);
    expect(s?.conditions).toMatchObject({ grind: 9, waterTemp: 100 });
    expect(text(s)).toEqual(['前回は酸味が強かった、挽き目を 1 目盛り細かくします']);
  });
  it('湯温が下限なら苦味でも湯温は下げず、挽き目だけ動かす', () => {
    const s = suggestNext([brew(1, t(0, 1), { waterTemp: SUGGEST.minTemp })], 1);
    expect(s?.conditions).toMatchObject({ grind: 11, waterTemp: SUGGEST.minTemp });
    expect(text(s)).toEqual(['前回は苦味が強かった、挽き目を 1 目盛り粗くします']);
  });
  it('湯を減らすと豆量以下になるときは豆量を増やすよう促す', () => {
    const s = suggestNext([brew(1, t(-1, 0), { beanWeight: 15, waterWeight: 20 })], 1);
    expect(s?.conditions.waterWeight).toBe(20);
    expect(text(s)).toEqual(['前回は薄かった、豆量を増やしてください']);
  });
});

describe('当てはめ（条件の異なる記録が 3 件以上）', () => {
  it('濃さ: 直線から 0 になる湯量を推定する（幅の上限内）', () => {
    // 比 15 で濃さ 2、比 16〜17 で濃さ 1。この直線が 0 になる比は最新の比より大きいので、湯を増やす
    const hist = [
      brew(1, t(2, 0), { waterWeight: 225 }),
      brew(2, t(1, 0), { waterWeight: 240 }),
      brew(3, t(1, 0), { waterWeight: 255 }),
      brew(4, t(1, 0), { waterWeight: 250 }),
    ];
    const s = suggestNext(hist, 1);
    expect(s?.changes).toEqual([{ change: expect.stringMatching(/^湯量を \d+ g 増やします$/), basis: 'これまでの記録から', applied: true }]);
    const delta = s!.conditions.waterWeight - 250;
    expect(delta).toBeGreaterThan(0);
    expect(delta).toBeLessThanOrEqual(SUGGEST.maxWaterChange);
  });
  it('濃さ: 推定が遠くても 1 回の変化は上限幅まで', () => {
    const hist = [
      brew(1, t(2, 0), { waterWeight: 150 }),
      brew(2, t(1, 0), { waterWeight: 200 }),
      brew(3, t(1, 0), { waterWeight: 250 }),
    ];
    const s = suggestNext(hist, 1);
    // 比 10, 13.3, 16.7 に対し濃さ 2, 1, 1: 傾きは緩く、0 になる湯量は約 333 g で遠い
    expect(s?.conditions.waterWeight).toBe(250 + SUGGEST.maxWaterChange);
    expect(text(s)).toEqual(['これまでの記録から、湯量を 30 g 増やします']);
  });
  it('偏り: 直線から 0 になる挽き目を推定し、上限幅に収める', () => {
    const hist = [
      brew(1, t(0, 2), { grind: 6 }),
      brew(2, t(0, 1), { grind: 8 }),
      brew(3, t(0, 1), { grind: 10 }),
    ];
    // 粗いほど酸味側。最新(10, +1)は苦味 → 粗くする。傾きは緩く大きく動くので上限 3
    const s = suggestNext(hist, 1);
    expect(s?.conditions.grind).toBe(10 + SUGGEST.maxGrindChange);
    expect(text(s)).toEqual(['これまでの記録から、挽き目を 3 目盛り粗くし、湯温を 1 ℃ 下げます']);
  });
  it('濃さ: 薄いときは直線から湯量を減らす', () => {
    const hist = [
      brew(1, t(1, 0), { waterWeight: 235 }),
      brew(2, t(0, 0), { waterWeight: 250 }),
      brew(3, t(-1, 0), { waterWeight: 270 }),
    ];
    const s = suggestNext(hist, 1);
    expect(s?.conditions.waterWeight).toBe(252);
    expect(text(s)).toEqual(['これまでの記録から、湯量を 18 g 減らします']);
  });
  it('偏り: 酸味のときは直線から挽き目を細かくする', () => {
    const hist = [
      brew(1, t(0, 1), { grind: 8 }),
      brew(2, t(0, 0), { grind: 10 }),
      brew(3, t(0, -1), { grind: 12 }),
    ];
    const s = suggestNext(hist, 1);
    expect(s?.conditions).toMatchObject({ grind: 10, waterTemp: 93 });
    expect(text(s)).toEqual(['これまでの記録から、挽き目を 2 目盛り細かくし、湯温を 1 ℃ 上げます']);
  });
  it('偏り: 挽き目が null の記録は当てはめから除く', () => {
    const hist = [
      brew(1, t(0, 2), { grind: 6 }),
      brew(2, t(0, 1), { grind: null }),
      brew(3, t(0, 1), { grind: 8 }),
      brew(4, t(0, 1), { grind: 10 }),
    ];
    expect(suggestNext(hist, 1)?.changes[0].basis).toBe('これまでの記録から');
  });
  it('未記録の味わいは当てはめに使わない', () => {
    const hist = [
      brew(1, t(2, 0), { waterWeight: 240 }),
      brew(2, null, { waterWeight: 300 }),
      brew(3, t(1, 0), { waterWeight: 250 }),
    ];
    // 味わい付きは 2 条件だけなので当てはめず、少数記録方式
    expect(text(suggestNext(hist, 1))).toEqual(['前回は濃かった、湯量を 10 g 増やします']);
  });
  it('条件がすべて同じなら少数記録方式へ戻る', () => {
    const hist = [brew(1, t(1, 1)), brew(2, t(1, 1)), brew(3, t(1, 1))];
    const s = suggestNext(hist, 1);
    expect(s?.conditions).toMatchObject({ waterWeight: 260, grind: 11 });
    expect(s?.changes[0].basis).toBe('前回は濃かった');
  });
  it('条件の違う記録が 2 件では当てはめない', () => {
    const hist = [
      brew(1, t(2, 0), { waterWeight: 240 }),
      brew(2, t(1, 0), { waterWeight: 250 }),
      brew(3, t(1, 0), { waterWeight: 250 }),
    ];
    expect(suggestNext(hist, 1)?.changes[0].basis).toBe('前回は濃かった');
  });
  it('傾きがほぼ 0 なら少数記録方式へ戻る', () => {
    const hist = [
      brew(1, t(1, 0), { waterWeight: 225 }),
      brew(2, t(1, 0), { waterWeight: 240 }),
      brew(3, t(1, 0), { waterWeight: 250 }),
    ];
    expect(suggestNext(hist, 1)?.changes[0].basis).toBe('前回は濃かった');
  });
  it('傾きの向きが逆（湯が増えるほど濃い）なら少数記録方式へ戻る', () => {
    const hist = [
      brew(1, t(-1, 0), { waterWeight: 225 }),
      brew(2, t(0, 0), { waterWeight: 240 }),
      brew(3, t(1, 0), { waterWeight: 250 }),
    ];
    expect(suggestNext(hist, 1)?.changes[0].basis).toBe('前回は濃かった');
  });
  it('推定の向きが最新の味わいと逆なら少数記録方式へ戻る', () => {
    // 傾きは負だが、直線が 0 になる湯量は最新（濃い）より少ない
    const hist = [
      brew(1, t(2, 0), { waterWeight: 180 }),
      brew(2, t(-2, 0), { waterWeight: 225 }),
      brew(3, t(1, 0), { waterWeight: 270 }),
    ];
    const s = suggestNext(hist, 1);
    expect(text(s)).toEqual(['前回は濃かった、湯量を 10 g 増やします']);
    expect(s?.conditions.waterWeight).toBe(280);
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
    const before = { beanWeight: latest.beanWeight, waterWeight: latest.waterWeight, grind: latest.grind, waterTemp: latest.waterTemp, pours: latest.pours };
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

  const levels = [-2, -1, 0, 1, 2];
  for (const strength of levels) {
    for (const bias of levels) {
      it(`味わい 強さ ${strength} / 偏り ${bias}（挽き目・湯温の設定違いすべて）`, () => {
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
    const s = check([brew(1, t(-1, 0), { beanWeight: 15, waterWeight: 20 })]);
    expect(s.changes).toEqual([{ change: '豆量を増やしてください', basis: '前回は薄かった', applied: false }]);
  });

  it('当てはめの経路でも、上限で止まる場合でも、変更と条件が合う', () => {
    const water = [
      brew(1, t(2, 0), { waterWeight: 150 }),
      brew(2, t(1, 0), { waterWeight: 200 }),
      brew(3, t(1, 0), { waterWeight: 250 }),
    ];
    expect(check(water).changes[0]).toEqual({ change: '湯量を 30 g 増やします', basis: 'これまでの記録から', applied: true });
    const grind = [
      brew(1, t(0, 2), { grind: 6 }),
      brew(2, t(0, 1), { grind: 8 }),
      brew(3, t(0, 1), { grind: 10 }),
    ];
    expect(check(grind).changes[0].applied).toBe(true);
    const grindNoSetting = grind.map((b) => ({ ...b, grind: null }));
    expect(check(grindNoSetting).changes[0].applied).toBe(false);
  });
});
