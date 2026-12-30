import { SELF_ID } from '@/domain/people';
import type { Brew, BrewConditions, Pour, Preset, Taste } from '@/domain/types';
import { defaultConditions, latestBrew, withPreset } from './defaults';
import { dialSpecs, dialText, spokenDial } from './dial';
import { knownPours, planPours } from './plan';
import { describePour, pastTaste, suggestNext, type Suggestion } from './suggest';
import { learn, type Sample } from './suggestModel';

const t = (strength: number, bias: number): Taste => ({ strength, bias });
const pour = (start: number, end: number, water: number) => ({ start, end, water });
const allTastes = [-1, 0, 1].flatMap((strength) => [-1, 0, 1].map((bias) => t(strength, bias)));

/** 60 g ずつ 5 投で、注ぎ終わりは 3:00。 */
const fivePours = [60, 120, 180, 240, 300].map((water, i) => pour(i * 40, i * 40 + 20, water));
/** 蒸らしのあと 2 投で、注ぎ終わりは 2:30。 */
const threePours = [pour(0, 30, 60), pour(45, 75, 180), pour(120, 150, 300)];
const fiveCups = { beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 90, pours: fivePours };
const empty = { beanWeight: null, waterWeight: null, grind: null, waterTemp: null };

let seq = 0;
/** 1 人目が自分の、tastes の順に評価した抽出。 */
function brew(startedAt: number, tastes: Taste | (Taste | null)[] | null, over: Partial<Brew> = {}): Brew {
  seq += 1;
  return {
    id: seq, beanId: 1, startedAt, durationSec: 180, notes: '', invites: [], ...fiveCups,
    tastes: [tastes].flat().flatMap((taste, i) => (taste ? [{ personId: SELF_ID + i, taste, notes: '' }] : [])),
    ...over,
  };
}

type PresetPlan = BrewConditions & Pick<Preset, 'pours'>;

/** 前回の条件か、プリセットを選んだときの条件から始める提案。 */
function suggest(brews: Brew[], preset: PresetPlan | null = null, beanId: number | null = 1): Suggestion | null {
  const previous = defaultConditions(brews, beanId);
  return suggestNext(brews, beanId, preset ? withPreset(previous, preset) : previous, preset);
}
const textOf = (brews: Brew[], preset?: PresetPlan) => suggest(brews, preset)?.change.text;

describe('提案なし', () => {
  it('その豆の抽出がないか、前回の自分の味わいが未記録なら、前の味わいやゲストの味わいがあっても null', () => {
    expect(suggest([])).toBeNull();
    expect(suggest([brew(1, t(1, 0), { beanId: 2 })])).toBeNull();
    expect(suggest([brew(1, t(1, 0)), brew(2, null)])).toBeNull();
    expect(suggest([brew(1, [null, t(1, 0)])])).toBeNull();
  });
});

describe('1 杯目のあとの一手', () => {
  it.each([
    [t(0, -1), '挽き目を 2 クリック細かくします', { grind: 16 }],
    [t(0, 1), '挽き目を 2 クリック粗くします', { grind: 20 }],
    [t(1, 0), '湯量を 20 g 増やします', { waterWeight: 320 }],
    [t(-1, 0), '湯量を 20 g 減らします', { waterWeight: 280 }],
    [t(1, -1), '湯量を 30 g 増やします', { waterWeight: 330 }],
    [t(-1, 1), '湯量を 30 g 減らします', { waterWeight: 270 }],
    [t(1, 1), '挽き目を 2 クリック粗くします', { grind: 20 }],
    [t(-1, -1), '挽き目を 2 クリック細かくします', { grind: 16 }],
    [t(0, 0), 'この条件を続けます', {}],
  ])('%j なら「%s」。注ぎ方の記録がなくても同じ', (taste, text, changed) => {
    for (const pours of [fivePours, []]) {
      const s = suggest([brew(1, taste, { pours })])!;
      expect(s.kind).toBe(text === 'この条件を続けます' ? 'keep' : 'adjust');
      expect(s.conditions).toEqual({ beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 90, ...changed });
      expect(s.change).toMatchObject({ text, applied: true });
      expect(s.plan?.map(({ water }) => water)).toEqual('waterWeight' in changed && pours.length
        ? [1, 2, 3, 4, 5].map((n) => n * changed.waterWeight / 5) : undefined);
    }
  });

  it('二人で飲んだら、だれが先でも、二人の真ん中に近づける', () => {
    expect(textOf([brew(1, [t(0, -1), t(0, 0)])])).toBe('挽き目を 1 クリック細かくします');
    expect(textOf([brew(1, [t(0, 0), t(0, -1)])])).toBe('挽き目を 1 クリック細かくします');
    expect(textOf([brew(1, [t(0, -1), t(0, 1)])])).toBe('この条件を続けます');
    expect(textOf([brew(1, [t(0, -1), t(0, -1)])])).toBe('挽き目を 2 クリック細かくします');
  });

  it('評価の並び順で提案は変わらない', () => {
    const previous = brew(1, [t(0, 1), t(1, 0), t(-1, 0)], { grind: 20 });
    const latest = brew(2, [t(0, 0), t(1, 1), t(-1, 0)]);
    const [self, thick, thin] = latest.tastes;
    const expected = suggest([latest, previous]);
    expect(expected?.kind).toBe('adjust');
    for (const tastes of [[self, thin, thick], [thick, self, thin], [thin, thick, self]]) {
      expect(suggest([{ ...latest, tastes }, previous])).toEqual(expected);
    }
  });
});

describe('続けて淹れる', () => {
  it('2 クリック細かくして苦くなったら 1 クリック戻し、まだ酸っぱければさらに細かくする', () => {
    const first = brew(1, t(0, -1));
    expect(textOf([brew(2, t(0, 1), { grind: 16 }), first])).toBe('挽き目を 1 クリック粗くします');
    expect(textOf([brew(2, t(0, -1), { grind: 16 }), first])).toBe('挽き目を 2 クリック細かくします');
  });

  it('ちょうどよい杯が続いたあとの一度の外れでは、1 杯目より小さく動かす', () => {
    const steady = Array.from({ length: 10 }, (_, i) => brew(i, t(0, 0)));
    expect(textOf([...steady, brew(10, t(0, -1))])).toBe('挽き目を 1 クリック細かくします');
  });

  /** アプリの初めの仮定のとおりに味が変わる飲み手が、提案に従って cups 杯淹れる。strength と bias は、1 杯目の味の、好みからのずれ。 */
  function keepBrewing(strength: number, bias: number, cups: number, preset: PresetPlan | null) {
    const level = (value: number) => (value > 0.5 ? 1 : value < -0.5 ? -1 : 0);
    const brews: Brew[] = [];
    let recipe: BrewConditions & { pours: Pour[] } = fiveCups;
    return Array.from({ length: cups }, (_, cup) => {
      const { grind, waterTemp, waterWeight, beanWeight, pours } = recipe;
      expect(pours.at(-1)).toEqual(pour(160, 180, waterWeight!));
      const [finer, hotter, less, richer] = [18 - grind!, waterTemp! - 90, (300 - waterWeight!) / 10, (beanWeight! - 18) * 2];
      const taste = t(
        level(strength + 0.15 * finer + 0.15 * hotter + 0.2 * less + 0.2 * richer),
        level(bias + 0.35 * finer + 0.15 * hotter - 0.05 * less - 0.05 * richer),
      );
      brews.push(brew(cup, taste, recipe));
      const { kind, conditions, plan } = suggestNext(brews, 1, defaultConditions(brews, 1), preset)!;
      recipe = { ...conditions, pours: preset ? planPours(preset.pours, preset.waterWeight, conditions.waterWeight) : plan ?? pours };
      return { taste, kind };
    });
  }

  it.each([[1, 1], [-1, -1], [0.9, -0.9], [-0.9, 0.9], [1.2, 0], [0, 1.5]])(
    '好みから（%d, %d）ずれた人にも 4 杯目までにちょうどよい杯が出て、そのあとは同じ条件に落ち着く', (strength, bias) => {
      for (const preset of [null, fiveCups]) {
        const results = keepBrewing(strength, bias, 8, preset);
        expect(results[0].taste).not.toEqual(t(0, 0));
        for (const { taste } of results.slice(3)) expect(taste).toEqual(t(0, 0));
        for (const { kind } of results.slice(4)) expect(kind).toBe('keep');
      }
    },
  );
});

describe('学ぶ記録', () => {
  /** 挽き目を 1 クリック細かくすると、酸味から苦味まで大きく動いた記録。 */
  const sharp = [brew(1, t(0, 1), { grind: 17 }), brew(2, t(0, -1)), brew(3, t(0, 1), { grind: 17 })];
  const latest = brew(5, t(0, -1));

  it('ゲストだけが評価した抽出からも学び、だれも評価していない抽出とほかの豆は使わない', () => {
    expect(textOf([latest])).toBe('挽き目を 2 クリック細かくします');
    expect(textOf([latest, ...sharp])).toBe('挽き目を 1 クリック細かくします');
    const guests = sharp.map((b) => ({ ...b, tastes: b.tastes.map((rating) => ({ ...rating, personId: 2 })) }));
    expect(textOf([latest, ...guests])).toBe('挽き目を 1 クリック細かくします');
    const unused = [...sharp.map((b) => ({ ...b, tastes: [] })), ...sharp.map((b) => ({ ...b, beanId: 2 }))];
    expect(suggest([latest, ...unused])).toEqual(suggest([latest]));
  });

  it('5 投で学んだ記録を、3 投で淹れたあとも、3 投のプリセットを選んだときも使う', () => {
    const third = brew(5, t(0, -1), { pours: threePours });
    expect(textOf([third])).toBe('挽き目を 2 クリック細かくします');
    expect(textOf([third, ...sharp])).toBe('挽き目を 1 クリック細かくします');
    const preset = { ...fiveCups, pours: threePours };
    expect(textOf([latest], preset)).toBe('挽き目を 3 クリック細かくします');
    expect(textOf([latest, ...sharp], preset)).toBe('挽き目を 1 クリック細かくします');
  });

  it('豆なしは豆なしの記録だけを見る', () => {
    const none = [latest, ...sharp].map((b) => ({ ...b, beanId: null }));
    expect(suggest([brew(9, t(0, 0)), ...none], null, null)).toEqual(suggest([latest, ...sharp]));
  });

  it('同じ時刻の抽出があっても、条件と味わいを前回の抽出（latestBrew）の 1 件から取る', () => {
    const bitter = brew(5, t(0, 1), { grind: 20 });
    const sour = brew(5, t(0, -1), { grind: 30 });
    for (const brews of [[bitter, sour], [sour, bitter]]) {
      const s = suggest(brews);
      expect(s?.change.basis).toBe(latestBrew(brews) === bitter ? '前回は苦かった' : '前回は酸っぱかった');
      expect(Math.abs(s!.conditions.grind! - latestBrew(brews)!.grind!)).toBeLessThan(5);
    }
  });
});

describe('プリセットを選んだとき', () => {
  it('プリセットの値から始めて、条件だけを動かす。未入力の値は前回から取り、前回との違いも味の見込みに入れる', () => {
    // 前回がちょうどよかったので、粗いプリセットを、前回の挽き目まで戻す。
    const s = suggest([brew(1, t(0, 0))], { ...fiveCups, grind: 24, waterTemp: null })!;
    expect(s).toMatchObject({ kind: 'adjust', conditions: { beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 90 }, change: { text: '挽き目を 6 クリック細かくします' } });
  });

  it.each([
    ['grind', 18, 38, '挽き目を 19 クリック細かくします'],
    ['waterTemp', 80, 99, '湯温を 13 ℃ 下げます'],
    ['waterWeight', 300, 400, '湯量を 60 g 減らします'],
    ['beanWeight', 18, 28, '豆量を 4 g 減らします'],
  ] as const)('ちょうどよかった前回から離れた値は、動かす手間に見合うところまで戻す（%s が %d から %d）', (field, from, to, text) => {
    const only = { ...empty, pours: [] };
    expect(textOf([brew(1, t(0, 0), { ...only, [field]: from })], { ...only, [field]: to })).toBe(text);
  });

  it('前回かプリセットの注ぎ方が分からなければ、注ぎ方の違いはないとみなす', () => {
    for (const [previous, planned] of [[[], fivePours], [fivePours, []]]) {
      expect(textOf([brew(1, t(0, -1), { pours: previous })], { ...fiveCups, pours: planned })).toBe('挽き目を 2 クリック細かくします');
    }
  });

  it('注ぎ方と予定は、注ぎ方を変えるほかにない外れでも変えない', () => {
    const cup = brew(1, t(0, -1), { ...empty, waterWeight: 300 });
    expect(suggest([cup])?.change.pour).toBeDefined();
    const s = suggest([cup], { ...empty, waterWeight: 300, pours: fivePours })!;
    expect(s.change.pour ?? s.plan).toBeUndefined();
    expect(suggest([brew(1, t(1, 0))], fiveCups)).toMatchObject({ conditions: { waterWeight: 320 }, plan: undefined });
  });
});

describe('注ぎ方の変更', () => {
  /** 湯量だけが決まっていて、ほかの条件は動かせない記録。 */
  const only = (taste: Taste, pours: Pour[]) => suggest([brew(1, taste, { ...empty, waterWeight: 300, pours })])!;

  it('注湯時間は、投目の時刻を同じ割合で伸び縮みさせて、5 秒単位に丸める', () => {
    const s = only(t(0, -1), fivePours);
    expect(s.change).toMatchObject({ text: '注ぎ終わりを 3 分 20 秒 に遅らせます', applied: true, moves: [], pour: { field: 'end', index: 4, up: true } });
    expect(s.plan).toEqual([pour(0, 20, 60), pour(45, 65, 120), pour(90, 110, 180), pour(135, 155, 240), pour(180, 200, 300)]);
    expect(only(t(0, 1), fivePours).change).toMatchObject({ text: '注ぎ終わりを 2 分 40 秒 に早めます', pour: { field: 'end', up: false } });
  });

  it('途中の投の時刻は、その投の注ぎ始めと注ぎ終わりだけを動かす', () => {
    const s = only(t(1, -1), [pour(0, 30, 40), pour(40, 60, 200), pour(170, 180, 300)]);
    expect(s.change).toMatchObject({ text: '2 投目を 55 秒 に遅らせます', pour: { field: 'start', index: 1, up: true } });
    expect(s.plan).toEqual([pour(0, 30, 40), pour(55, 75, 200), pour(170, 180, 300)]);
  });

  it('途中の投の湯は、次の投との間で移し、累計ではその投の 1 か所だけが変わる', () => {
    const s = only(t(0, -1), [pour(0, 30, 60), pour(60, 90, 160), pour(330, 360, 300)]);
    expect(s.change).toMatchObject({ text: '2 投目を 95 g に減らし、3 投目を増やします', pour: { field: 'water', index: 1, up: false } });
    expect(s.plan).toEqual([pour(0, 30, 60), pour(60, 90, 155), pour(330, 360, 300)]);
  });

  it('文の数字は、いまの予定から読む。時刻は画面と読み上げで書き方が違う', () => {
    expect(describePour({ field: 'end', index: 4, up: true }, fivePours, dialText)).toBe('注ぎ終わりを 3:00 に遅らせます');
    expect(describePour({ field: 'start', index: 2, up: true }, fivePours, dialText)).toBe('3 投目を 1:20 に遅らせます');
    expect(describePour({ field: 'start', index: 2, up: false }, fivePours, spokenDial)).toBe('3 投目を 1 分 20 秒 に早めます');
    expect(describePour({ field: 'water', index: 0, up: false }, threePours, dialText)).toBe('1 投目を 60 g に減らし、2 投目を増やします');
    expect(describePour({ field: 'water', index: 1, up: true }, threePours, dialText)).toBe('2 投目を 120 g に増やし、3 投目を減らします');
  });
});

describe('未入力の数字', () => {
  it('反映できる変更がなければ、手元で変えることを同じ大きさで示し、未入力のままにする', () => {
    for (const [taste, text, move] of [
      [t(0, -1), '挽き目を 2 クリック細かくしてください', { field: 'grind', direction: 'down', amount: 2 }],
      [t(1, 0), '湯量を 20 g 増やしてください', { field: 'waterWeight', direction: 'up', amount: 20 }],
    ] as const) {
      expect(suggest([brew(1, taste, { ...empty, pours: [] })])).toMatchObject({
        kind: 'adjust', conditions: empty, plan: undefined, change: { text, applied: false, moves: [{ ...move, applied: false }] },
      });
    }
    expect(suggest([brew(1, t(0, 0), { ...empty, pours: [] })])).toEqual({
      kind: 'keep', conditions: empty, change: { text: 'この条件を続けます', basis: '前回はちょうどよかった', applied: true, moves: [] },
    });
  });

  it('入力のある数字に良い変更があれば、そちらを反映できる変更として選ぶ', () => {
    expect(suggest([brew(1, t(0, -1), { grind: null })])).toMatchObject({
      conditions: { grind: null, waterTemp: 92 }, change: { text: '湯温を 2 ℃ 上げます', applied: true },
    });
  });
});

describe('提案する範囲', () => {
  it.each([
    ['挽き目が 1 クリックなら、それより細かくしない', { grind: 1 }, t(0, -1), '湯温を 2 ℃ 上げます'],
    ['湯温は 99 ℃ を越えない', { grind: null, waterTemp: 99 }, t(0, -1), '注ぎ終わりを 3 分 20 秒 に遅らせます'],
    ['99 ℃ を越えていても、下げることはできる', { grind: null, waterTemp: 100 }, t(0, 1), '湯温を 2 ℃ 下げます'],
    ['80 ℃ に届かなくても、上げることはできる', { grind: null, waterTemp: 60 }, t(0, -1), '湯温を 2 ℃ 上げます'],
    ['豆量は 8 g より減らさない', { ...empty, beanWeight: 8, pours: [] }, t(1, 0), '湯量を 20 g 増やしてください'],
    ['各投の湯は 10 g より減らさない', { ...empty, waterWeight: 300, pours: [pour(0, 30, 60), pour(60, 90, 74), pour(330, 360, 300)] }, t(0, -1), '湯量を 10 g 増やします'],
    ['1 投目の時刻は動かさない', { ...empty, waterWeight: 300, pours: [pour(0, 150, 200), pour(170, 180, 300)] }, t(1, -1), '湯量を 20 g 増やします'],
    ['投の間は 5 秒より詰めない', { ...empty, waterWeight: 300, pours: [pour(0, 30, 40), pour(40, 60, 200), pour(75, 180, 300)] }, t(1, -1), '2 投目を 50 秒 に遅らせます'],
    ['豆量以下の湯量にしない', { ...empty, beanWeight: 18, waterWeight: 25, pours: [] }, t(-1, 0), '豆量を 0.5 g 増やします'],
  ])('%s', (_, over, taste, text) => {
    expect(textOf([brew(1, taste, over)])).toBe(text);
  });

  it('どの条件と評価でも、変えるのは 1 か所で、文と動く量と反映後の値が合い、範囲に収まる', () => {
    const pourSets = [
      [], [pour(0, 30, 300)], fivePours, threePours,
      Array.from({ length: 12 }, (_, i) => pour(i * 20, i * 20 + 10, (i + 1) * 25)), fivePours.map((p) => ({ ...p, water: null })),
    ];
    const ends = [{}, { beanWeight: 8, grind: 1, waterTemp: 80 }, { beanWeight: 99.9, grind: 500, waterTemp: 99 }, { ...empty, beanWeight: 16.1 }, { grind: null, waterTemp: null }];
    const labels = { beanWeight: '豆量', waterWeight: '湯量', grind: '挽き目', waterTemp: '湯温' };
    const keys = ['beanWeight', 'waterWeight', 'grind', 'waterTemp'] as const;
    for (const recipe of ends.flatMap((over) => pourSets.map((pours) => ({ ...fiveCups, ...over, pours })))) {
      for (const taste of allTastes) {
        const brews = [brew(1, t(1, 1), { pours: [pour(0, 30, 300)] }), brew(2, [taste, t(1, -1), t(0, -1)], recipe)];
        const before = JSON.stringify(brews);
        for (const preset of [null, fiveCups, { ...recipe, grind: 25 }]) {
          const start = preset ? withPreset(recipe, preset) : recipe;
          const { conditions, change, plan } = suggest(brews, preset)!;
          const changed = keys.filter((key) => conditions[key] !== start[key]);
          expect(changed).toEqual(change.moves.filter(({ applied }) => applied).map(({ field }) => field));
          expect(changed.length + (change.pour ? 1 : 0)).toBeLessThanOrEqual(1);
          for (const { field, direction, amount, applied } of change.moves) {
            expect(change.text.startsWith(`${labels[field]}を ${amount} `)).toBe(true);
            expect(amount % { beanWeight: 0.5, waterWeight: 10, grind: 1, waterTemp: 1 }[field]).toBe(0);
            if (applied) expect(conditions[field]).toBe(Number((start[field]! + (direction === 'up' ? amount : -amount)).toFixed(1)));
          }
          const { beanWeight, waterWeight, grind, waterTemp } = conditions;
          expect(beanWeight).toBeGreaterThanOrEqual(8);
          expect(beanWeight).toBeLessThanOrEqual(dialSpecs.beanWeight.max);
          expect(waterWeight ?? Infinity).toBeGreaterThan(beanWeight!);
          expect(grind ?? 1).toBeGreaterThanOrEqual(1);
          expect(grind ?? 1).toBeLessThanOrEqual(dialSpecs.grind.max);
          expect(waterTemp ?? 80).toBeGreaterThanOrEqual(80);
          expect(waterTemp ?? 80).toBeLessThanOrEqual(99);
          if (plan) {
            expect(knownPours(plan, waterWeight)).toEqual(plan);
            expect(plan[0].start).toBe(0);
            expect(plan.at(-1)!.end).toBeLessThanOrEqual(360);
            plan.forEach(({ start: from, water }, i) => {
              expect(water - (plan[i - 1]?.water ?? 0)).toBeGreaterThanOrEqual(10);
              if (i > 0) expect(from - plan[i - 1].end).toBeGreaterThanOrEqual(5);
            });
          }
        }
        expect(JSON.stringify(brews)).toBe(before);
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
  const sample = (tastes: [number, Taste][], over: Partial<Sample> = {}): Sample =>
    ({ ...fiveCups, ...over, tastes: tastes.map(([personId, taste]) => ({ personId, taste, notes: '' })) });
  const unchanged = [0, 0, 0, 0, 0, 0];

  it.each([
    ['挽き目の入力の有無が違う', { grind: null }],
    ['注ぎ方の入力の有無が違う', { pours: null }],
  ])('前回と%s抽出からは学ばない', (_, other) => {
    const latest = sample([[SELF_ID, t(0, 1)]]);
    const previous = sample([[SELF_ID, t(0, -1)]], { waterTemp: 91, ...other });
    expect(learn([previous, latest])(unchanged)).toEqual(learn([latest])(unchanged));
  });

  it('どちらも注ぎ方が分からない抽出どうしは、湯量の差を前半と後半に半分ずつ分けて学ぶ', () => {
    // むらなく注いだ抽出どうしと、同じ見込みになる。
    const even = (waterWeight: number) => [pour(0, 100, waterWeight)];
    const history = (known: boolean) => [280, 300].map((waterWeight, i) =>
      sample([[SELF_ID, t(i, 0)]], { waterWeight, pours: known ? even(waterWeight) : null }));
    const [known, unknown] = [true, false].map((pours) => learn(history(pours))([0, 0, 0, 0, 1, 2]));
    known.forEach((v, i) => expect(unknown[i]).toBeCloseTo(v, 12));
  });

  it('一杯ずつの更新は、全員の評価をまとめて解く正規分布の条件付き分布と一致する', () => {
    const history = [
      sample([[1, t(1, -1)], [2, t(0, 1)]], { grind: 20, pours: threePours }),
      sample([[2, t(-1, -1)], [3, t(1, 1)]], { waterTemp: 93, beanWeight: 17 }),
      sample([[1, t(0, 1)]], { grind: 16, waterWeight: 150, pours: [pour(0, 90, 150)] }),
      sample([[3, t(0, 0)], [1, t(-1, 0)]]),
    ];
    // 挽き目、湯温、豆量、注湯時間、前半の湯、後半の湯。
    const phi = ({ grind, waterTemp, beanWeight, pours }: Sample) => {
      const end = pours!.at(-1)!.end;
      const parts = pours!.map((p, i) => ({ grams: p.water - (pours![i - 1]?.water ?? 0), late: 1 / (1 + Math.exp(-10 * ((p.start + p.end) / 2 / end - 0.5))) }));
      const water = (share: (late: number) => number) => parts.reduce((sum, { grams, late }) => sum + grams / 10 * share(late), 0);
      return [-grind!, waterTemp!, beanWeight! * 2, end / 10, water((late) => 1 - late), water((late) => late)];
    };
    const last = phi(history[3]);
    const ratings = history.flatMap((s, at) => s.tastes.map(({ personId, taste }) => ({ at, personId, taste, x: phi(s).map((v, i) => v - last[i]) })));
    type Point = { at: number; personId: number; x: number[] }
    const spread = [1 / 20, 1 / 20, 1 / 20, 1 / 200, 1 / 50, 1 / 50];
    // 効き目の分 + 0.97 の「杯の差」乗 ×（カップの分 + 同じ人なら人の分）
    const covariance = (a: Point, b: Point) =>
      dot(a.x.map((v, i) => v * spread[i]), b.x) + 0.97 ** Math.abs(a.at - b.at) * (1 / 2 + (a.personId === b.personId ? 1 / 2 : 0));
    const k = ratings.map((a, i) => ratings.map((b, j) => covariance(a, b) + (i === j ? 1 / 3 : 0)));
    const usual = [[0.15, 0.15, 0.2, 0.1, -0.1, -0.3], [0.35, 0.15, -0.05, 0.15, -0.1, 0.2]];

    const predict = learn(history);
    for (const x of [unchanged, ratings[0].x, [2, -1, 0.5, 3, -4, 5]]) {
      const predicted = predict(x);
      (['strength', 'bias'] as const).forEach((axis, i) => {
        const residual = solve(k, ratings.map((r) => r.taste[axis] - dot(usual[i], r.x)));
        // 前回の一杯を評価した 2 人の、見込みの平均。
        const each = [3, 1].map((personId) => dot(usual[i], x) + dot(ratings.map((r) => covariance({ at: 4, personId, x }, r)), residual));
        expect(predicted[i]).toBeCloseTo((each[0] + each[1]) / 2, 9);
      });
    }
  });

  it('同じ淹れ方を続けると、最新の一杯の重みは小さくなって約 0.33 に落ち着く', () => {
    // それまでが普通で最新だけが 1 なら、見込みは最新の一杯の重みに、戻す割合を掛けた値。
    const weights = Array.from({ length: 60 }, (_, n) =>
      learn([...Array.from({ length: n }, () => sample([[SELF_ID, t(0, 0)]])), sample([[SELF_ID, t(0, 1)]])])(unchanged)[1] / 0.97);
    expect(weights[0]).toBeCloseTo(0.75);
    expect(weights[1]).toBeCloseTo(0.47);
    weights.slice(1, 10).forEach((w, i) => expect(w).toBeLessThan(weights[i]));
    expect(weights[59]).toBeCloseTo(0.33);
  });
});
