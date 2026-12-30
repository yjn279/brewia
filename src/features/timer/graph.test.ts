import type { Pour } from '@/domain/types';
import { themes } from '@/theme/tokens';
import { currentBand, currentPath, graphHeight, graphParts, graphSeconds, isCurve, LAYERS, spokenPours, type GraphPlace } from './graph';

const rule = themes.light.pourGraph;
const pour = (start: number, end: number | null, water: number | null): Pour => ({ start, end, water });
// 同じ間隔で注ぐ count 投の予定。1 投に span 秒ずつ、length 秒かけて注ぐ。
const even = (count: number, span = 45, length = 20) => Array.from({ length: count }, (_, index) => pour(index * span, index * span + length, 50 * (index + 1)));
const five = even(5);
const PLACE: GraphPlace = { width: 191, height: 104, scale: 1, seconds: 200 };
const place = (plan: Pour[], pours: Pour[] = [], extra: Partial<GraphPlace> = {}, elapsed = 0): GraphPlace => ({ ...PLACE, seconds: graphSeconds(plan, pours, elapsed), ...extra });
const texts = (labels: { text: string }[]) => labels.map(({ text }) => text);

type Box = { left: number; top: number; right: number; bottom: number };

// 線分が、数字の枠の中を通るか。線の太さの分だけ枠を広げて見る。
function crosses(from: { x: number; y: number }, to: { x: number; y: number }, { left, top, right, bottom }: Box, half: number): boolean {
  let [start, end] = [0, 1];
  for (const [at, move, low, high] of [[from.x, to.x - from.x, left - half, right + half], [from.y, to.y - from.y, top - half, bottom + half]]) {
    if (move === 0) { if (at <= low || at >= high) return false; continue; }
    const [near, far] = [(low - at) / move, (high - at) / move].sort((a, b) => a - b);
    [start, end] = [Math.max(start, near), Math.min(end, far)];
  }
  return start < end;
}

// 累計湯量の数字に重なる、線と点。
function overlaps(plan: Pour[], pours: Pour[], at: GraphPlace, elapsed: number) {
  const parts = graphParts(rule, at, plan, pours);
  if (parts.kind !== 'curve') return [];
  const path = currentPath(rule, at, plan, pours, elapsed);
  const { x, y } = path[path.length - 1];
  const boxes = parts.labels.map(({ left, top, width }): Box => ({ left, top, right: left + width, bottom: top + rule.label * at.scale - rule.mark }));
  const over = (line: { x: number; y: number }[], width: number) => boxes.some((box) => line.slice(1).some((to, index) => crosses(line[index], to, box, width / 2)));
  return [
    ...(over(parts.planned, rule.line.planned) ? ['planned' as const] : []), ...(over(parts.poured, rule.line.poured) ? ['poured' as const] : []),
    ...(over(path, rule.line.poured) || over([{ x, y }, { x, y: at.height - rule.label * at.scale }], rule.line.now) ? ['current' as const] : []),
    ...(boxes.some((box) => Math.hypot(x - within(x, box.left, box.right), y - within(y, box.top, box.bottom)) < rule.dot / 2) ? ['dot' as const] : []),
  ];
}
const within = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));
const layer = (name: (typeof LAYERS)[number]) => LAYERS.indexOf(name);

// 数字が場所からはみ出さず、決めた間を空けて並ぶ。線と帯も、場所の中にある。
function check(plan: Pour[], pours: Pour[], at: GraphPlace, elapsed: number) {
  const parts = graphParts(rule, at, plan, pours);
  const height = rule.label * at.scale;
  for (const [labels, apart] of [[parts.times, rule.apart.time], [parts.labels, rule.apart.water]] as const) {
    for (const [index, label] of labels.entries()) {
      expect(label.left).toBeGreaterThanOrEqual(0);
      expect(label.left + label.width).toBeLessThanOrEqual(at.width + 1e-9);
      expect(label.top).toBeGreaterThanOrEqual(0);
      expect(label.top + height).toBeLessThanOrEqual(at.height + 1e-9);
      for (const other of labels.slice(index + 1)) {
        const beside = Math.max(label.left, other.left) - Math.min(label.left + label.width, other.left + other.width);
        const above = Math.abs(label.top - other.top) - height;
        expect(Math.max(beside, above)).toBeGreaterThanOrEqual(apart - 1e-9);
      }
    }
  }
  // 数字に重なる線は数字の後ろに、点は手前に描く。
  for (const name of overlaps(plan, pours, at, elapsed)) {
    if (name === 'dot') expect(layer(name)).toBeGreaterThan(layer('labels'));
    else expect(layer(name)).toBeLessThan(layer('labels'));
  }
  for (const label of parts.labels) expect(label.top + height).toBeLessThanOrEqual(parts.times[0].top + 1e-9);
  if (parts.kind === 'curve') {
    for (const { x, y } of [...parts.planned, ...parts.poured, ...currentPath(rule, at, plan, pours, elapsed)]) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(at.width + 1e-9);
      expect(y).toBeGreaterThanOrEqual(height - 1e-9);
      expect(y).toBeLessThanOrEqual(at.height - height + 1e-9);
    }
    return;
  }
  const now = currentBand(rule, at, pours, elapsed);
  for (const { left, width } of [...parts.planned, ...parts.poured, ...(now ? [now] : [])]) {
    expect(left).toBeGreaterThanOrEqual(0);
    expect(width).toBeGreaterThanOrEqual(rule.mark);
    expect(left + width).toBeLessThanOrEqual(at.width + 1e-9);
  }
}

describe('数字と線が、場所の中に重ならずに収まる', () => {
  const missing = [pour(0, 20, 50), pour(45, null, 100), pour(90, 110, null)];
  const cases: [string, Pour[], Pour[], number][] = [
    ...Array.from({ length: 30 }, (_, index): [string, Pour[], Pour[], number] => [`${index + 1} 投の予定`, even(index + 1), [], 0]),
    ...Array.from({ length: 30 }, (_, index): [string, Pour[], Pour[], number] => [`予定なしで ${index + 1} 投`, [], even(index + 1).map(({ start, end }) => pour(start, end, null)), 45 * index + 30]),
    ['間の短い 10 投', even(10, 6, 5), [], 0],
    ['すべて 0 秒の予定', even(5, 0, 0), [pour(0, 0, 50), pour(0, null, null)], 3],
    ['同じ秒に押した投目', five, [pour(0, 0, 50), pour(0, 0, 100), pour(0, null, null)], 1],
    ['予定のない、同じ秒に押した投目', [], [pour(0, 0, null), pour(0, 0, null), pour(5, null, null)], 5],
    ['欠けた予定', missing, [], 0],
    ['欠けた予定で注いでいる', missing, [pour(0, 25, 50), pour(40, null, null)], 47],
    ['注ぎ始めだけの予定', [pour(0, null, null)], [pour(0, null, null)], 4],
    ['予定より多い投目', five, [...five, pour(210, 220, null), pour(230, null, null)], 236],
    ['予定より早い', five, [pour(0, 10, 50), pour(15, 25, 100), pour(30, null, null)], 33],
    ['予定より遅い', five, [pour(0, 60, 50), pour(120, null, null)], 150],
    ['予定を過ぎた', five, [pour(0, 20, 50), pour(700, null, null)], 725],
    ['まだ何も注ぎ終えていない', [], [pour(0, null, null)], 0],
  ];
  const places: Partial<GraphPlace>[] = [{}, { height: 240 }, { width: 218, height: 222 }, { width: 335, height: 120, scale: 1.4 }];
  it.each(cases)('%s', (_, plan, pours, elapsed) => {
    for (const extra of places) {
      const height = isCurve(plan) ? extra.height ?? PLACE.height : graphHeight(rule, false, extra.scale ?? 1);
      check(plan, pours, place(plan, pours, { ...extra, height }, elapsed), elapsed);
    }
  });
});

describe('線と点と、累計湯量の数字の重なり', () => {
  it('予定の線は、数字に重ならない', () => {
    for (const plan of [five, even(10), even(3)]) expect(overlaps(plan, [], place(plan), 0)).not.toContain('planned');
  });
  it('早く注ぐと、進んだ線も、いまの線と点も、数字に重なる', () => {
    const early = [pour(0, 10, 50), pour(15, 25, 100), pour(30, 40, 150), pour(45, 55, 200), pour(60, null, null)];
    expect(overlaps(five, early, place(five, early), 70)).toContain('poured');
    const seen = Array.from({ length: 60 }, (_, elapsed) => overlaps(five, [pour(0, 5, 50), pour(5, null, null)], PLACE, elapsed + 5)).flat();
    expect(seen).toEqual(expect.arrayContaining(['current', 'dot']));
  });
});

describe('高さと形', () => {
  it('折れ線は最小 104、帯は 60', () => {
    expect([graphHeight(rule, true, 1), graphHeight(rule, false, 1)]).toEqual([104, 60]);
  });
  it('時刻と累計湯量がそろった予定だけを、折れ線にする', () => {
    expect(isCurve(five)).toBe(true);
    for (const plan of [[], [pour(0, null, 50)], [pour(0, 20, 50), pour(45, 65, null)]]) expect(isCurve(plan)).toBe(false);
  });
});

describe('時間の軸', () => {
  it('予定の終わりまで。予定がなければ 3:00 まで', () => {
    expect([graphSeconds(five, [], 0), graphSeconds([], [], 0), graphSeconds(even(3, 0, 0), [], 0), graphSeconds([pour(0, null, 50), pour(40, null, 100)], [], 0)]).toEqual([200, 180, 180, 40]);
  });
  it('超えたときだけ、次の分ちょうどまで広げる', () => {
    expect([200, 201, 240, 241].map((elapsed) => graphSeconds(five, [], elapsed))).toEqual([200, 240, 240, 300]);
    expect([180, 181, 240].map((elapsed) => graphSeconds([], [], elapsed))).toEqual([180, 240, 240]);
    expect(graphSeconds(five, [pour(0, 250, 50)], 248)).toBe(300);
  });
});

describe('数字の間引き', () => {
  it('両端の時刻と、最後の累計湯量を残す。単位は最後だけに付ける', () => {
    const parts = graphParts(rule, place(five), five, []);
    expect(texts(parts.times)).toEqual(['0:00', '3:20', '1:30', '2:15']);
    expect(texts(parts.labels)).toEqual(['250 g', '50', '100', '150', '200']);
  });
  it('広い場所では、注ぎ始めの時刻が増える', () => {
    expect(texts(graphParts(rule, place(five, [], { width: 330 }), five, []).times)).toEqual(['0:00', '3:20', '0:45', '1:30', '2:15']);
  });
  it('投目が多ければ省く', () => {
    const many = even(30);
    const parts = graphParts(rule, place(many), many, []);
    expect(texts(parts.times).slice(0, 2)).toEqual(['0:00', '22:05']);
    expect(parts.labels[0].text).toBe('1500 g');
    expect(parts.labels.length).toBeLessThan(30);
  });
  it('実際の時刻は、予定があれば出さず、なければ出す', () => {
    const pours = [pour(0, 35, null), pour(80, null, null)];
    expect(texts(graphParts(rule, place(five, pours), five, pours).times)).toEqual(texts(graphParts(rule, place(five), five, []).times));
    expect(texts(graphParts(rule, place([], pours, { width: 330 }), [], pours).times)).toEqual(['0:00', '0:35', '1:20']);
  });
});

describe('いまの位置と、進んだ線', () => {
  // 点を、秒と累計湯量に戻す。
  const spots = (points: { x: number; y: number }[], at = PLACE) => points.map(({ x, y }) => [Math.round(x / at.width * at.seconds), Math.round((1 - (y - rule.label) / (at.height - 2 * rule.label)) * 250)]);
  const path = (pours: Pour[], elapsed: number) => spots(currentPath(rule, PLACE, five, pours, elapsed));

  it('注ぎ終えた投目は、実際の時刻と累計湯量を結ぶ', () => {
    const parts = graphParts(rule, PLACE, five, [pour(0, 30, 50), pour(60, 75, 100), pour(100, null, null)]);
    if (parts.kind !== 'curve') throw new Error('折れ線になりません');
    expect(spots(parts.poured)).toEqual([[0, 0], [0, 0], [30, 50], [60, 50], [75, 100], [100, 100]]);
    expect(spots(parts.planned).slice(0, 5)).toEqual([[0, 0], [0, 0], [20, 50], [45, 50], [65, 100]]);
  });
  it('注いでいる投目は、予定と同じ長さをかけて目標まで進み、着いたら水平に続く', () => {
    expect(path([pour(0, null, null)], 0)).toEqual([[0, 0], [0, 0]]);
    expect(path([pour(0, null, null)], 10)).toEqual([[0, 0], [10, 25]]);
    expect(path([pour(0, null, null)], 32)).toEqual([[0, 0], [20, 50], [32, 50]]);
  });
  it('早くても遅くても、押した時刻から始まる', () => {
    expect(path([pour(0, 20, 50), pour(30, null, null)], 40)).toEqual([[30, 50], [40, 75]]);
    expect(path([pour(0, 20, 50), pour(80, null, null)], 90)).toEqual([[80, 50], [90, 75]]);
  });
  it('休んでいる間は水平に進む', () => {
    expect(path([pour(0, 20, 50)], 30)).toEqual([[20, 50], [30, 50]]);
  });
  it('丸めた記録が経過時間より先なら、記録した所に留まる', () => {
    expect(path([pour(0, 20, 50), pour(45, null, null)], 43)).toEqual([[45, 50], [45, 50]]);
  });
  it('予定より多い投目は、湯量がわからないので高さを変えない', () => {
    const all = [...five.map((planned, index) => (index < 4 ? planned : { ...planned, end: 190 })), pour(195, null, null)];
    expect(path(all, 199)).toEqual([[195, 250], [199, 250]]);
  });
  it('長さのない予定の投目は、縦に進む', () => {
    const plan = [pour(0, 0, 50), pour(0, 100, 250)];
    expect(spots(currentPath(rule, { ...PLACE, seconds: 100 }, plan, [pour(0, null, null)], 5), { ...PLACE, seconds: 100 })).toEqual([[0, 0], [0, 50], [5, 50]]);
  });
});

describe('帯', () => {
  it('注ぎ終わりの欠けた予定は細い印だけにし、注いでいる帯はいまの位置まで伸びる', () => {
    const plan = [pour(0, 50, null), pour(100, null, null)];
    const at = { ...PLACE, width: 200, height: 60, seconds: 200 };
    const parts = graphParts(rule, at, plan, [pour(0, 40, null), pour(110, null, null)]);
    expect(parts).toMatchObject({ kind: 'bands', planned: [{ left: 0, width: 50 }, { left: 100, width: rule.mark }], poured: [{ left: 0, width: 40 }] });
    expect(currentBand(rule, at, [pour(110, null, null)], 130)).toEqual({ left: 110, width: 20 });
    expect(currentBand(rule, at, [pour(110, null, null)], 108)).toEqual({ left: 110, width: rule.mark });
    expect(currentBand(rule, at, [pour(110, 130, null)], 140)).toBeNull();
  });
  it('いまの位置が進んでも、番号と時刻は変わらない', () => {
    const pours = [pour(0, 20, null), pour(45, null, null)];
    const [before, after] = [50, 170].map((elapsed) => graphParts(rule, place([], pours, { height: 60 }, elapsed), [], pours));
    expect(after).toEqual(before);
    expect(texts(before.labels)).toEqual(['2', '1']);
  });
});

describe('投目ごとの読み上げ', () => {
  it('注いだ投目は実際の値、注いでいる投目には注ぎ終わりの予定、まだの投目は予定を告げる', () => {
    expect(spokenPours(five.slice(0, 3), [pour(0, 25, 50), pour(40, null, null)], true)).toEqual([
      { label: '1 投目', value: '0:00 から 0:25、累計 50 g' },
      { label: '2 投目', value: '0:40 から、累計 100 g、注ぎ終わりの予定 1:05' },
      { label: '3 投目の予定', value: '1:30 から 1:50、累計 150 g' },
    ]);
  });
  it('計測が止まっているあいだは、注ぎ終わりの予定を告げない', () => {
    expect(spokenPours(five.slice(0, 1), [pour(0, null, null)], false)).toEqual([{ label: '1 投目', value: '0:00 から、累計 50 g' }]);
  });
  it('予定がないか欠けていれば、わかる値だけを告げる', () => {
    expect(spokenPours([], [pour(0, null, null)], true)).toEqual([{ label: '1 投目', value: '0:00 から' }]);
    expect(spokenPours([pour(0, null, 50)], [], false)).toEqual([{ label: '1 投目の予定', value: '0:00 から、累計 50 g' }]);
  });
});
