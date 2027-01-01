import { ALL_GEAR } from '@/domain/gear';
import { SELF_ID } from '@/domain/people';
import type { Brew, BrewConditions, Gear, Pour, Preset, Taste } from '@/domain/types';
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
/** 60 g ずつ 5 投で、注ぎ終わりは 2:10。 */
const quickPours = [pour(0, 15, 60), pour(30, 45, 120), pour(60, 75, 180), pour(90, 105, 240), pour(115, 130, 300)];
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

/** 前回の抽出か、preset を選んだ直後から始める提案。 */
function suggest(brews: Brew[], preset: PresetPlan | null = null, beanId: number | null = 1, gear: Gear = ALL_GEAR): Suggestion | null {
  return suggestNext(brews, beanId, preset, gear, preset ? withPreset(defaultConditions(brews, beanId), preset) : undefined);
}
/** 提案の変えるところ。条件なら { 項目: 動かす量 }、注ぎ方なら pour、続けるなら {}。 */
function changeOf(brews: Brew[], preset?: PresetPlan) {
  const { move, pour: poured } = suggest(brews, preset)!;
  return poured ?? (move ? { [move.field]: move.delta } : {});
}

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
    [t(0, -1), { field: 'grind', delta: -2 }],
    [t(0, 1), { field: 'grind', delta: 2 }],
    [t(1, 0), { field: 'waterWeight', delta: 20 }],
    [t(-1, 0), { field: 'waterWeight', delta: -20 }],
    [t(1, -1), { field: 'waterWeight', delta: 30 }],
    [t(-1, 1), { field: 'waterWeight', delta: -30 }],
    [t(1, 1), { field: 'grind', delta: 2 }],
    [t(-1, -1), { field: 'grind', delta: -2 }],
  ] as const)('%j なら %j。注ぎ方の記録がなくても同じ', (taste, move) => {
    const { field, delta } = move;
    for (const pours of [fivePours, []]) {
      const s = suggest([brew(1, taste, { pours })])!;
      expect(s.move).toEqual(move);
      expect(s.conditions).toEqual({ beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 90, [field]: fiveCups[field] + delta });
      expect(s.plan?.map(({ water }) => water)).toEqual(field === 'waterWeight' && pours.length
        ? [1, 2, 3, 4, 5].map((n) => n * (300 + delta) / 5) : undefined);
    }
  });

  it('ちょうどよければ、同じ条件を続ける', () => {
    for (const pours of [fivePours, []]) {
      expect(suggest([brew(1, t(0, 0), { pours })])).toEqual({
        text: 'この条件を続けます', basis: '前回はちょうどよかった', conditions: { beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 90 },
      });
    }
  });

  it.each([
    ['注ぎ終わりが 2:10 の 5 投', quickPours],
    ['60 g・120 g・120 g で、注ぎ終わりが 2:05 の 3 投', [pour(0, 15, 60), pour(45, 70, 180), pour(100, 125, 300)]],
  ])('濃くて酸っぱいか、薄くて苦ければ、途中の投より先に湯量を動かす（%s）', (_, pours) => {
    expect(changeOf([brew(1, t(1, -1), { pours })])).toEqual({ waterWeight: 30 });
    expect(changeOf([brew(1, t(-1, 1), { pours })])).toEqual({ waterWeight: -30 });
  });

  it('二人で飲んだら、だれが先でも、二人の真ん中に近づける', () => {
    expect(changeOf([brew(1, [t(0, -1), t(0, 0)])])).toEqual({ grind: -1 });
    expect(changeOf([brew(1, [t(0, 0), t(0, -1)])])).toEqual({ grind: -1 });
    expect(changeOf([brew(1, [t(0, -1), t(0, 1)])])).toEqual({});
    expect(changeOf([brew(1, [t(0, -1), t(0, -1)])])).toEqual({ grind: -2 });
  });

  it('評価の並び順で提案は変わらない', () => {
    const previous = brew(1, [t(0, 1), t(1, 0), t(-1, 0)], { grind: 20 });
    const latest = brew(2, [t(0, 0), t(1, 1), t(-1, 0)]);
    const [self, thick, thin] = latest.tastes;
    const expected = suggest([latest, previous]);
    expect(expected?.move).toBeDefined();
    for (const tastes of [[self, thin, thick], [thick, self, thin], [thin, thick, self]]) {
      expect(suggest([{ ...latest, tastes }, previous])).toEqual(expected);
    }
  });
});

describe('続けて淹れる', () => {
  it('2 クリック細かくして苦くなったら 1 クリック戻し、まだ酸っぱければさらに細かくする', () => {
    const first = brew(1, t(0, -1));
    expect(changeOf([brew(2, t(0, 1), { grind: 16 }), first])).toEqual({ grind: 1 });
    expect(changeOf([brew(2, t(0, -1), { grind: 16 }), first])).toEqual({ grind: -2 });
  });

  it('ちょうどよい杯が続いたあとの一度の外れでは、1 杯目より小さく動かす', () => {
    const steady = Array.from({ length: 10 }, (_, i) => brew(i, t(0, 0)));
    expect(changeOf([...steady, brew(10, t(0, -1))])).toEqual({ grind: -1 });
  });

  /** アプリの初めの仮定のとおりに味が変わる飲み手が、提案に従って cups 杯淹れる。strength と bias は、1 杯目の味の、好みからのずれ。 */
  function keepBrewing(strength: number, bias: number, cups: number, preset: PresetPlan | null) {
    const level = (value: number) => (value > 0.5 ? 1 : value < -0.5 ? -1 : 0);
    const brews: Brew[] = [];
    let recipe: BrewConditions & { pours: Pour[] } = fiveCups;
    return Array.from({ length: cups }, (_, cup) => {
      const { grind, waterTemp, waterWeight, beanWeight, pours } = recipe;
      expect(pours.at(-1)).toEqual(pour(160, 180, waterWeight!));
      const [finer, hotter, less] = [18 - grind!, waterTemp! - 90, (300 - waterWeight! * 18 / beanWeight!) / 10];
      const taste = t(
        level(strength + 0.15 * finer + 0.15 * hotter + 0.2 * less),
        level(bias + 0.35 * finer + 0.15 * hotter - 0.05 * less),
      );
      brews.push(brew(cup, taste, recipe));
      const { text, conditions, plan } = suggestNext(brews, 1, preset, ALL_GEAR)!;
      recipe = { ...conditions, pours: preset ? planPours(preset.pours, preset.waterWeight, conditions.waterWeight) : plan ?? pours };
      return { taste, text };
    });
  }

  it.each([[1, 1], [-1, -1], [0.9, -0.9], [-0.9, 0.9], [1.2, 0], [0, 1.5]])(
    '好みから（%d, %d）ずれた人にも 4 杯目までにちょうどよい杯が出て、そのあとは同じ条件に落ち着く', (strength, bias) => {
      for (const preset of [null, fiveCups]) {
        const results = keepBrewing(strength, bias, 8, preset);
        expect(results[0].taste).not.toEqual(t(0, 0));
        for (const { taste } of results.slice(3)) expect(taste).toEqual(t(0, 0));
        for (const { text } of results.slice(4)) expect(text).toBe('この条件を続けます');
      }
    },
  );
});

describe('学ぶ記録', () => {
  /** 挽き目を 1 クリック細かくすると、酸味から苦味まで大きく動いた記録。 */
  const sharp = [brew(1, t(0, 1), { grind: 17 }), brew(2, t(0, -1)), brew(3, t(0, 1), { grind: 17 })];
  const latest = brew(5, t(0, -1));

  it('ゲストだけが評価した抽出からも学び、だれも評価していない抽出とほかの豆は使わない', () => {
    expect(changeOf([latest])).toEqual({ grind: -2 });
    expect(changeOf([latest, ...sharp])).toEqual({ grind: -1 });
    const guests = sharp.map((b) => ({ ...b, tastes: b.tastes.map((rating) => ({ ...rating, personId: 2 })) }));
    expect(changeOf([latest, ...guests])).toEqual({ grind: -1 });
    const unused = [...sharp.map((b) => ({ ...b, tastes: [] })), ...sharp.map((b) => ({ ...b, beanId: 2 }))];
    expect(suggest([latest, ...unused])).toEqual(suggest([latest]));
  });

  it('5 投で学んだ記録を、3 投で淹れたあとも、3 投のプリセットを選んだときも使う', () => {
    const third = brew(5, t(0, -1), { pours: threePours });
    expect(changeOf([third])).toEqual({ grind: -2 });
    expect(changeOf([third, ...sharp])).toEqual({ grind: -1 });
    const preset = { ...fiveCups, pours: threePours };
    expect(changeOf([latest], preset)).toEqual({ grind: -3 });
    expect(changeOf([latest, ...sharp], preset)).toEqual({ grind: -1 });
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
      expect(s?.basis).toBe(latestBrew(brews) === bitter ? '前回は苦かった' : '前回は酸っぱかった');
      expect(Math.abs(s!.conditions.grind! - latestBrew(brews)!.grind!)).toBeLessThan(5);
    }
  });
});

describe('プリセットを選んだとき', () => {
  it('プリセットの値から始めて、条件だけを動かす。未入力の値は前回から取り、前回との違いも味の見込みに入れる', () => {
    // 前回がちょうどよかったので、粗いプリセットを、前回の挽き目まで戻す。
    expect(suggest([brew(1, t(0, 0))], { ...fiveCups, grind: 24, waterTemp: null })).toMatchObject({
      move: { field: 'grind', delta: -6 }, conditions: { beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 90 },
    });
  });

  it.each([
    [{ grind: 18 }, { grind: 38 }, { grind: -19 }],
    [{ waterTemp: 80 }, { waterTemp: 99 }, { waterTemp: -13 }],
    [{ waterWeight: 300 }, { waterWeight: 400 }, { waterWeight: -70 }],
    [{ beanWeight: 18 }, { beanWeight: 12 }, { beanWeight: 1 }],
    [{ beanWeight: 18, waterWeight: 300 }, { beanWeight: 24, waterWeight: 300 }, { waterWeight: 40 }],
  ])('ちょうどよかった前回から離れた値や、豆と湯の比は、動かす手間に見合うところまで戻す（%j から %j なら %j）', (from, to, change) => {
    const only = { ...empty, pours: [] };
    expect(changeOf([brew(1, t(0, 0), { ...only, ...from })], { ...only, ...to })).toEqual(change);
  });

  it.each([
    ['15%・85% の 2 投', [pour(0, 30, 0.15), pour(45, 150, 1)]],
    ['20%・40%・40% の 3 投', [pour(0, 30, 0.2), pour(45, 75, 0.6), pour(120, 150, 1)]],
    ['均等な 5 投', fivePours.map((p) => ({ ...p, water: p.water / 300 }))],
  ])('豆と湯の比が同じで分量だけが違うプリセットを選ぶと、ちょうどよければ続け、湯量を変えてちょうどよくなったあとなら、その比に近づける（%s）', (_, shares) => {
    const serving = (beanWeight: number, waterWeight: number) =>
      ({ ...fiveCups, beanWeight, waterWeight, pours: shares.map((p) => ({ ...p, water: Math.round(p.water * waterWeight) })) });
    const [g12, g15, g18, g24, g30] = [12, 15, 18, 24, 30].map((beanWeight) => serving(beanWeight, beanWeight * 50 / 3));
    for (const [from, to] of [[g15, g30], [g30, g15], [g12, g24], [g24, g12], [g18, g12]]) {
      expect(changeOf([brew(1, t(0, 0), from)], to)).toEqual({});
    }
    for (const [strength, delta] of [[1, 20], [-1, -20]]) {
      const first = brew(1, t(strength, 0), g18);
      expect(changeOf([first])).toEqual({ waterWeight: delta });
      const second = brew(2, t(0, 0), serving(18, 300 + delta));
      for (const preset of [g15, g30]) expect(changeOf([second, first], preset)).toEqual({ waterWeight: delta });
    }
  });

  it.each([
    ['全体が 10 秒遅い', [pour(0, 25, 60), pour(40, 55, 120), pour(70, 85, 180), pour(100, 115, 240), pour(125, 140, 300)]],
    ['最後の投だけ 10 秒遅い', [...quickPours.slice(0, 4), pour(125, 140, 300)]],
    ['最後の投だけ 20 秒遅い', [...quickPours.slice(0, 4), pour(135, 150, 300)]],
    ['最後の投が 3:00 で終わる', [...quickPours.slice(0, 4), pour(115, 180, 300)]],
  ])('選んだまま次の一杯に進めば、前回の実績から始める。予定より遅れても（%s）、ちょうどよければ続ける', (_, pours) => {
    expect(suggestNext([brew(1, t(0, 0), { pours })], 1, { ...fiveCups, pours: quickPours }, ALL_GEAR)).toEqual({
      text: 'この条件を続けます', basis: '前回はちょうどよかった', conditions: { beanWeight: 18, waterWeight: 300, grind: 18, waterTemp: 90 },
    });
  });

  it('前回かプリセットの注ぎ方が分からなければ、注ぎ方の違いはないとみなす', () => {
    for (const [previous, planned] of [[[], fivePours], [fivePours, []]]) {
      expect(changeOf([brew(1, t(0, -1), { pours: previous })], { ...fiveCups, pours: planned })).toEqual({ grind: -2 });
    }
  });

  it('前回の豆量か湯量が分からなければ、湯の違いはないとみなす', () => {
    const preset = { ...fiveCups, waterWeight: 400, pours: fivePours.map((p) => ({ ...p, water: p.water * 4 / 3 })) };
    for (const unknown of [{ beanWeight: null }, { waterWeight: null, pours: [] }]) {
      expect(changeOf([brew(1, t(0, 0), unknown)], preset)).toEqual({});
    }
  });

  it('選んだ直後も、選んだまま進んだ次の一杯でも、注ぎ方と予定は、注ぎ方を変えるほかにない外れでも変えない', () => {
    const cup = brew(1, t(0, -1), { ...empty, waterWeight: 300 });
    const preset = { ...empty, waterWeight: 300, pours: fivePours };
    expect(suggest([cup])?.pour).toBeDefined();
    for (const s of [suggest([cup], preset), suggestNext([cup], 1, preset, ALL_GEAR)]) {
      expect(s?.pour).toBeUndefined();
      expect(s?.plan).toBeUndefined();
      expect(s?.conditions).toEqual({ ...empty, waterWeight: 300 });
    }
  });
});

describe('持っていない道具', () => {
  const without = { grinder: false, thermometer: false };
  it('挽き目と湯温を変える案は出さず、次に良いところを変える', () => {
    const cup = [brew(1, t(0, -1))];
    expect(changeOf(cup)).toEqual({ grind: -2 });
    const s = suggest(cup, null, 1, without)!;
    expect(s.move?.field).not.toBe('grind');
    expect(s.move?.field).not.toBe('waterTemp');
    expect(s.move ?? s.pour).toBeDefined();
    expect(s.conditions).toMatchObject({ grind: 18, waterTemp: 90 });
  });
  it('手で変える案にも、挽き目と湯温を出さない', () => {
    const cup = [brew(1, t(0, -1), { ...empty, waterWeight: 300 })];
    const preset = { ...empty, waterWeight: 300, pours: fivePours };
    expect(suggest(cup, preset)?.move?.field).toBe('grind');
    const s = suggest(cup, preset, 1, without)!;
    expect(s.move).toBeUndefined();
    expect(s.text).toBe('この条件を続けます');
  });
});

describe('湯温の上限', () => {
  it.each([null, 18])('90 ℃ で酸っぱく、92 ℃ で苦ければ、湯温を 2 ℃ 下げる（挽き目 %j）', (grind) => {
    const brews = [brew(1, t(0, -1), { grind }), brew(2, t(0, 1), { grind, waterTemp: 92 })];
    expect(suggest(brews)).toEqual({
      basis: '前回は苦かった', conditions: { beanWeight: 18, waterWeight: 300, grind, waterTemp: 90 }, move: { field: 'waterTemp', delta: -2 },
    });
    // 温度計がなければ下げない。
    expect(suggest(brews, null, 1, { grinder: true, thermometer: false })?.move?.field).not.toBe('waterTemp');
  });

  it('ゲストだけが濃いと評価しても、湯温は上げない', () => {
    const cup = (guest: Taste) => changeOf([brew(1, [t(0, -1), guest], { ...empty, waterTemp: 90, pours: [] })]);
    expect(cup(t(0, -1))).toMatchObject({ waterTemp: expect.any(Number) });
    expect(cup(t(1, 0))).not.toHaveProperty('waterTemp');
  });

  it('濃いか苦い一杯のあとは、湯温の高いプリセットを選ぶと下げ、低いプリセットからは上げない', () => {
    const cup = [brew(1, t(0, 1))];
    expect(suggest(cup, { ...fiveCups, waterTemp: 96 })?.move).toEqual({ field: 'waterTemp', delta: -6 });
    expect(suggest(cup, { ...fiveCups, waterTemp: 84 })!.conditions.waterTemp).toBeLessThanOrEqual(84);
  });

  it('湯温が未入力なら、上げる文を出さない', () => {
    const only = { ...empty, waterWeight: 300 };
    const textOf = (tastes: Taste[]) => suggest([brew(1, tastes, only)], { ...only, pours: fivePours }, 1, { grinder: false, thermometer: true })?.text;
    expect(textOf([t(0, -1)])).toBe('湯温を 2 ℃ 上げてください');
    // 2 人の真ん中は酸っぱい側でも、1 人が濃いと評価していれば上げない。
    expect(textOf([t(-1, -1), t(1, 0)])).not.toMatch('湯温');
  });

  it('出発点の湯温が未入力で、前回が 85 ℃ で苦ければ、手元で下げる文にして、未入力のまま残す', () => {
    const origin = { ...fiveCups, waterTemp: null };
    expect(suggestNext([brew(1, t(0, 1), { waterTemp: 85 })], 1, { waterWeight: 300, pours: fivePours }, ALL_GEAR, origin)).toEqual({
      basis: '前回は苦かった', conditions: origin, move: { field: 'waterTemp', delta: -5 }, text: '湯温を 5 ℃ 下げてください',
    });
  });
});

describe('注ぎ方の変更', () => {
  /** 湯量だけが決まっていて、ほかの条件は動かせない記録。 */
  const only = (taste: Taste, pours: Pour[]) => suggest([brew(1, taste, { ...empty, waterWeight: 300, pours })])!;

  it('注湯時間は、投目の時刻を同じ割合で伸び縮みさせて、5 秒単位に丸める', () => {
    const s = only(t(0, -1), fivePours);
    expect(s.pour).toEqual({ field: 'end', index: 4, up: true });
    expect(s.plan).toEqual([pour(0, 20, 60), pour(45, 65, 120), pour(90, 110, 180), pour(135, 155, 240), pour(180, 200, 300)]);
    const sooner = only(t(0, 1), fivePours);
    expect(sooner.pour).toEqual({ field: 'end', index: 4, up: false });
    expect(sooner.plan).toEqual([pour(0, 20, 60), pour(35, 55, 120), pour(70, 90, 180), pour(105, 125, 240), pour(140, 160, 300)]);
  });

  it('途中の投の時刻は、その投の注ぎ始めと注ぎ終わりだけを動かす', () => {
    const pours = [pour(0, 15, 60), pour(40, 60, 180), pour(85, 105, 300)];
    const later = only(t(1, -1), pours);
    expect(later.pour).toEqual({ field: 'start', index: 1, up: true });
    expect(later.plan).toEqual([pours[0], pour(45, 65, 180), pours[2]]);
    const sooner = only(t(-1, 1), pours);
    expect(sooner.pour).toEqual({ field: 'start', index: 1, up: false });
    expect(sooner.plan).toEqual([pours[0], pour(35, 55, 180), pours[2]]);
  });

  it('途中の投の湯は、次の投との間で移し、累計ではその投の 1 か所だけが変わる', () => {
    const pours = [pour(0, 30, 60), pour(60, 90, 280), pour(330, 360, 300)];
    const less = only(t(1, -1), pours);
    expect(less.pour).toEqual({ field: 'water', index: 1, up: false });
    expect(less.plan).toEqual([pours[0], pour(60, 90, 275), pours[2]]);
    const more = only(t(-1, 1), pours);
    expect(more.pour).toEqual({ field: 'water', index: 1, up: true });
    expect(more.plan).toEqual([pours[0], pour(60, 90, 285), pours[2]]);
    // 湯量で足りる外れなら、湯量を先に動かす。
    expect(only(t(1, -1), [pour(0, 30, 60), pour(60, 90, 240), pour(330, 360, 300)]).move).toEqual({ field: 'waterWeight', delta: 20 });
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
    for (const [taste, entered, expected] of [
      [t(0, -1), {}, { text: '挽き目を 2 クリック細かくしてください', basis: '前回は酸っぱかった', move: { field: 'grind', delta: -2 } }],
      [t(1, 0), {}, { text: '湯量を 20 g 増やしてください', basis: '前回は濃かった', move: { field: 'waterWeight', delta: 20 } }],
      [t(-1, 0), { beanWeight: 18, waterWeight: 25 }, { text: '湯温を 2 ℃ 上げてください', basis: '前回は薄かった', move: { field: 'waterTemp', delta: 2 } }],
      [t(0, 0), {}, { text: 'この条件を続けます', basis: '前回はちょうどよかった' }],
    ] as const) {
      const conditions = { ...empty, ...entered };
      expect(suggest([brew(1, taste, { ...conditions, pours: [] })])).toEqual({ ...expected, conditions });
    }
  });

  it('豆量だけを入力した記録でも、豆量の違いから学ぶ', () => {
    const cup = (at: number, strength: number, beanWeight: number) => brew(at, t(strength, 0), { ...empty, beanWeight, pours: [] });
    expect(changeOf([cup(2, 0, 12), cup(1, 1, 12)])).toEqual({ waterWeight: 10 });
    expect(changeOf([cup(2, 0, 12), cup(1, 1, 15)])).toEqual({});
  });

  it('入力のある数字に良い変更があれば、そちらを反映できる変更として選ぶ', () => {
    expect(suggest([brew(1, t(0, -1), { grind: null })])).toMatchObject({
      move: { field: 'waterTemp', delta: 2 }, conditions: { grind: null, waterTemp: 92 },
    });
  });
});

describe('提案する範囲', () => {
  it.each([
    ['挽き目が 1 クリックなら、それより細かくしない', { grind: 1 }, t(0, -1), { waterTemp: 2 }],
    ['湯温は 99 ℃ を越えない', { grind: null, waterTemp: 99 }, t(0, -1), { field: 'end', index: 4, up: true }],
    ['99 ℃ を越えていても、下げることはできる', { grind: null, waterTemp: 100 }, t(0, 1), { waterTemp: -2 }],
    ['80 ℃ に届かなくても、上げることはできる', { grind: null, waterTemp: 60 }, t(0, -1), { waterTemp: 2 }],
    ['各投の湯は 10 g までは減らす', { ...empty, waterWeight: 300, pours: [pour(0, 30, 255), pour(60, 90, 270), pour(330, 360, 300)] }, t(1, -1), { field: 'water', index: 1, up: false }],
    ['各投の湯は 10 g より減らさない', { ...empty, waterWeight: 300, pours: [pour(0, 30, 255), pour(60, 90, 269), pour(330, 360, 300)] }, t(1, -1), { waterWeight: 10 }],
    ['1 投目の時刻は動かさない', { ...empty, waterWeight: 300, pours: [pour(0, 150, 200), pour(170, 180, 300)] }, t(1, -1), { waterWeight: 20 }],
    ['各投は 1 秒より短くしない', { ...empty, waterWeight: 300, pours: [pour(0, 15, 60), pour(65, 70, 180), pour(90, 110, 300)] }, t(0, 1), { field: 'start', index: 1, up: false }],
    ['投の間は 5 秒までは詰める', { ...empty, waterWeight: 300, pours: [pour(0, 15, 60), pour(40, 60, 180), pour(70, 105, 300)] }, t(1, -1), { field: 'start', index: 1, up: true }],
    ['投の間は 5 秒より詰めない', { ...empty, waterWeight: 300, pours: [pour(0, 15, 60), pour(40, 60, 180), pour(65, 105, 300)] }, t(1, -1), { waterWeight: 20 }],
    ['注ぎ終わりは 6:00 までは延ばす', { ...empty, waterWeight: 300, pours: [pour(0, 30, 60), pour(60, 350, 300)] }, t(0, -1), { field: 'end', index: 1, up: true }],
    ['注ぎ終わりは 6:00 を越えない', { ...empty, waterWeight: 300, pours: [pour(0, 30, 60), pour(60, 355, 300)] }, t(0, -1), { waterWeight: 10 }],
    ['湯量は 5 g より減らさない', { ...empty, beanWeight: 3.5, waterWeight: 14, pours: [] }, t(-1, 1), { beanWeight: 0.5 }],
    ['湯量は 1000 g までしか増やさない', { ...empty, waterWeight: 990, pours: [] }, t(1, 0), { waterWeight: 10 }],
    ['豆量以下の湯量にしない', { ...empty, beanWeight: 18, waterWeight: 25, pours: [] }, t(-1, 0), { waterTemp: 2 }],
    ['湯量と豆量の差を 0.5 g より小さくしない', { ...empty, beanWeight: 14.6, waterWeight: 25, pours: [] }, t(-1, 0), { waterTemp: 2 }],
  ])('%s', (_, over, taste, change) => {
    expect(changeOf([brew(1, taste, over)])).toEqual(change);
  });

  it('豆量は 8 g より減らさない', () => {
    const twice = (beanWeight: number) => [1, 2].map((at) => brew(at, t(1, -1), { ...empty, beanWeight, pours: [] }));
    expect(changeOf(twice(8.5))).toEqual({ beanWeight: -0.5 });
    expect(changeOf(twice(8))).toEqual({ waterWeight: 20 });
  });

  it('どの条件と評価でも、変えるのは 1 か所で、動く量と反映後の値が合い、範囲に収まる', () => {
    const pourSets = [
      [], [pour(0, 30, 300)], fivePours, threePours,
      Array.from({ length: 12 }, (_, i) => pour(i * 20, i * 20 + 10, (i + 1) * 25)), fivePours.map((p) => ({ ...p, water: null })),
    ];
    const ends = [{}, { beanWeight: 8, grind: 1, waterTemp: 80 }, { beanWeight: 99.9, grind: 500, waterTemp: 99 }, { ...empty, beanWeight: 16.1 }, { grind: null, waterTemp: null }];
    const labels = { beanWeight: '豆量', waterWeight: '湯量', grind: '挽き目', waterTemp: '湯温' };
    for (const recipe of ends.flatMap((over) => pourSets.map((pours) => ({ ...fiveCups, ...over, pours })))) {
      for (const taste of allTastes) {
        const brews = [brew(1, t(1, 1), { pours: [pour(0, 30, 300)] }), brew(2, [taste, t(1, -1), t(0, -1)], recipe)];
        const before = JSON.stringify(brews);
        const kept = { start: recipe, suggestion: suggestNext(brews, 1, fiveCups, ALL_GEAR)! };
        const chosen = [null, fiveCups, { ...recipe, grind: 25 }].map((preset) => ({ start: preset ?? recipe, suggestion: suggest(brews, preset)! }));
        for (const { start: from, suggestion } of [kept, ...chosen]) {
          const start = withPreset(recipe, from);
          const { text, conditions, move, pour: changedPour, plan } = suggestion;
          expect(move && changedPour).toBeUndefined();
          // 文は、反映できる変更がないときだけ持つ。
          expect(text === undefined).toBe(changedPour !== undefined || (move !== undefined && start[move.field] !== null));
          const expected = { ...start };
          if (move) {
            const { field, delta } = move;
            if (text !== undefined) expect(text.startsWith(`${labels[field]}を ${Math.abs(delta)} `)).toBe(true);
            expect(Math.abs(delta) % { beanWeight: 0.5, waterWeight: 10, grind: 1, waterTemp: 1 }[field]).toBe(0);
            if (start[field] !== null) expected[field] = Number((start[field] + delta).toFixed(1));
          }
          expect(conditions).toEqual(expected);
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
            plan.forEach(({ start: begin, water }, i) => {
              expect(water - (plan[i - 1]?.water ?? 0)).toBeGreaterThanOrEqual(10);
              if (i > 0) expect(begin - plan[i - 1].end).toBeGreaterThanOrEqual(5);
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
  const unchanged = [0, 0, 0, 0, 0];

  it.each([
    ['挽き目の入力の有無が違う', { grind: null }],
    ['豆量の入力の有無が違う', { beanWeight: null }],
    ['湯量の入力の有無が違う', { waterWeight: null }],
    ['注ぎ方の入力の有無が違う', { pours: fivePours }],
  ])('前回と%s抽出からは学ばない', (_, other) => {
    const latest = sample([[SELF_ID, t(0, 1)]], { pours: null });
    const previous = sample([[SELF_ID, t(0, -1)]], { waterTemp: 91, pours: null, ...other });
    expect(learn([previous, latest])(unchanged)).toEqual(learn([latest])(unchanged));
  });

  it('どちらも未入力の数字は、豆量 15 g、湯量 250 g とみなして学ぶ', () => {
    for (const [unknown, assumed, other] of [
      [{ beanWeight: null }, { beanWeight: 15 }, { waterWeight: 340 }],
      [{ waterWeight: null }, { waterWeight: 250 }, { beanWeight: 12 }],
    ]) {
      const [left, right] = [unknown, assumed].map((over) =>
        learn([sample([[SELF_ID, t(1, 0)]], { pours: null, ...over, ...other }), sample([[SELF_ID, t(0, 0)]], { pours: null, ...over })]));
      expect(left([1, 1, 0, 1, 1])).toEqual(right([1, 1, 0, 1, 1]));
    }
  });

  it('どちらも注ぎ方が分からない抽出どうしは、湯量の差を前半と後半に半分ずつ分けて学ぶ', () => {
    // むらなく注いだ抽出どうしと、同じ見込みになる。
    const even = (waterWeight: number) => [pour(0, 100, waterWeight)];
    const history = (known: boolean) => [280, 300].map((waterWeight, i) =>
      sample([[SELF_ID, t(i, 0)]], { waterWeight, pours: known ? even(waterWeight) : null }));
    const [known, unknown] = [true, false].map((pours) => learn(history(pours))([0, 0, 0, 1, 2]));
    known.forEach((v, i) => expect(unknown[i]).toBeCloseTo(v, 12));
  });

  it('一杯ずつの更新は、全員の評価をまとめて解く正規分布の条件付き分布と一致する', () => {
    const history = [
      sample([[1, t(1, -1)], [2, t(0, 1)]], { grind: 20, pours: threePours }),
      sample([[2, t(-1, -1)], [3, t(1, 1)]], { waterTemp: 93, beanWeight: 17 }),
      sample([[1, t(0, 1)]], { grind: 16, waterWeight: 150, pours: [pour(0, 90, 150)] }),
      sample([[3, t(0, 0)], [1, t(-1, 0)]]),
    ];
    // 挽き目、湯温、注湯時間、豆 18 g あたりの前半の湯と後半の湯。
    const phi = ({ grind, waterTemp, beanWeight, pours }: Sample) => {
      const end = pours!.at(-1)!.end;
      const parts = pours!.map((p, i) => ({ grams: p.water - (pours![i - 1]?.water ?? 0), late: 1 / (1 + Math.exp(-10 * ((p.start + p.end) / 2 / end - 0.5))) }));
      const water = (share: (late: number) => number) => parts.reduce((sum, { grams, late }) => sum + grams * 18 / beanWeight! / 10 * share(late), 0);
      return [-grind!, waterTemp!, end / 10, water((late) => 1 - late), water((late) => late)];
    };
    const last = phi(history[3]);
    const ratings = history.flatMap((s, at) => s.tastes.map(({ personId, taste }) => ({ at, personId, taste, x: phi(s).map((v, i) => v - last[i]) })));
    type Point = { at: number; personId: number; x: number[] }
    const spread = [1 / 20, 1 / 20, 1 / 200, 1 / 50, 1 / 50];
    // 効き目の分 + 0.97 の「杯の差」乗 ×（カップの分 + 同じ人なら人の分）
    const covariance = (a: Point, b: Point) =>
      dot(a.x.map((v, i) => v * spread[i]), b.x) + 0.97 ** Math.abs(a.at - b.at) * (1 / 2 + (a.personId === b.personId ? 1 / 2 : 0));
    const k = ratings.map((a, i) => ratings.map((b, j) => covariance(a, b) + (i === j ? 1 / 3 : 0)));
    const usual = [[0.15, 0.15, 0.1, -0.1, -0.3], [0.35, 0.15, 0.15, -0.1, 0.2]];

    const predict = learn(history);
    for (const x of [unchanged, ratings[0].x, [2, -1, 3, -4, 5]]) {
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
