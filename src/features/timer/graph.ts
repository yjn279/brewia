import type { Pour } from '@/domain/types';
import { spokenPour } from '@/logic/pours';
import { formatClock } from '@/logic/timer';

// 投目のグラフの寸法を決めるもの（pt）。値と意味は theme の pourGraph。
type GraphRule = { label: number; plot: number; band: number; mark: number; apart: { time: number; water: number } };
// 描く場所。width と height は大きさ、scale は数字の拡大の倍率、seconds は時間の軸の右の端の秒。
export type GraphPlace = { width: number; height: number; scale: number; seconds: number };
type Point = { x: number; y: number };
// 数字を収める枠。高さは、どれも label に scale をかけた長さ。
export type GraphLabel = { text: string; left: number; top: number; width: number };
type Band = { left: number; width: number };
// 折れ線の角。その秒に、累計で何 g か。
type Spot = { second: number; water: number };

// 予定がないときの、時間の軸の長さ（秒）。
const FREE_SECONDS = 180;
const MINUTE = 60;
// 数字の書体（caption）の、文字ごとの幅。実際より少し広くし、枠の中で数字が切れないようにする。
const WIDTHS: Record<string, number> = { ':': 4.6, '.': 4.6, ' ': 4.6, g: 8.8 };
const DIGIT_WIDTH = 8.4;

// 描く順。先のものほど後ろになる。早く注ぐと、進んだ線が累計湯量の数字の所を通るので、数字を線の手前に、いまの位置の点をさらに手前に描く。
export const LAYERS = ['planned', 'poured', 'current', 'labels', 'dot'] as const;

const lastSecond = (pours: readonly Pour[]) => Math.max(0, ...pours.map(({ start, end }) => end ?? start));
const textWidth = (text: string, scale: number) => scale * [...text].reduce((sum, letter) => sum + (WIDTHS[letter] ?? DIGIT_WIDTH), 0);
const within = (value: number, most: number) => Math.max(0, Math.min(value, most));

// 累計湯量の折れ線で描けるか。時刻か累計湯量の欠けた予定と、予定のない計測は、注いだ間を帯で描く。
export const isCurve = (plan: readonly Pour[]) => plan.length > 0 && plan.every(({ end, water }) => end !== null && water !== null);

// 時間の軸の長さ（秒）。予定の終わりまでとし、経過時間か記録した時刻がそれを超えたら、次の分ちょうどまで広げる。
export function graphSeconds(plan: readonly Pour[], pours: readonly Pour[], elapsed: number): number {
  const base = lastSecond(plan) || FREE_SECONDS;
  const reached = Math.max(lastSecond(pours), elapsed);
  return reached > base ? Math.ceil(reached / MINUTE) * MINUTE : base;
}

// グラフのいちばん低い高さ。帯では、いつもこの高さにする。
export const graphHeight = ({ label, plot, band }: GraphRule, curve: boolean, scale: number) => 2 * label * scale + (curve ? plot : band);

// 注ぎ終えた投目までの折れ線の角。湯量のわからない投目は、累計を変えずに水平に続ける。注いでいる投目は、注ぎ始めまで。
function pouredSpots(pours: readonly Pour[]): Spot[] {
  const spots: Spot[] = [{ second: 0, water: 0 }];
  let water = 0;
  for (const pour of pours) {
    spots.push({ second: pour.start, water });
    if (pour.end === null) continue;
    water = pour.water ?? water;
    spots.push({ second: pour.end, water });
  }
  return spots;
}

// 注ぎ終えた投目の先から、いまの位置まで。注いでいる投目は、予定と同じ長さをかけて予定の累計湯量まで進み、着いたら水平に続ける。
// 記録する秒は丸めるので、押した直後は経過時間より先のことがある。そのあいだは、記録した所に留まる。
function currentSpots(plan: readonly Pour[], pours: readonly Pour[], elapsed: number): Spot[] {
  const from = pouredSpots(pours).slice(-1)[0];
  const now = Math.max(elapsed, from.second);
  const target = pours.at(-1)?.end === null ? plan[pours.length - 1] : undefined;
  if (!target || target.end === null || target.water === null) return [from, { second: now, water: from.water }];
  const length = target.end - target.start;
  const full = from.second + length;
  if (now >= full) return [from, { second: full, water: target.water }, { second: now, water: target.water }];
  return [from, { second: now, water: from.water + (target.water - from.water) * (now - from.second) / length }];
}

const toX = ({ width, seconds }: GraphPlace, second: number) => width * second / seconds;

// 秒と累計湯量を、場所の中の点にする。縦は、上下の数字の分を空け、0 から予定の最後の累計湯量まで。
function toPoints({ label }: GraphRule, place: GraphPlace, plan: readonly Pour[], spots: readonly Spot[]): Point[] {
  const most = plan.at(-1)?.water;
  if (!most) throw new Error('累計湯量のない予定は、折れ線にできません。');
  const inset = label * place.scale;
  return spots.map(({ second, water }) => ({ x: toX(place, second), y: inset + (place.height - 2 * inset) * (1 - water / most) }));
}

// 注いだ間の帯。短くても見える幅にし、場所の右へはみ出さない。
function toBand({ mark }: GraphRule, place: GraphPlace, start: number, end: number): Band {
  const left = Math.min(toX(place, start), place.width - mark);
  return { left, width: Math.max(mark, Math.min(toX(place, end), place.width) - left) };
}

// 先のものから置き、置いたものと apart 空かないものは省く。
function spread(labels: readonly GraphLabel[], height: number, apart: number): GraphLabel[] {
  const placed: GraphLabel[] = [];
  for (const label of labels) {
    const clear = placed.every((other) => label.left >= other.left + other.width + apart || other.left >= label.left + label.width + apart
      || Math.abs(label.top - other.top) >= height + apart);
    if (clear) placed.push(label);
  }
  return placed;
}

// 先頭に最後のものを移した並び。最後の値を、必ず残すため。
const lastFirst = <Item>(items: readonly Item[]) => [...items.slice(-1), ...items.slice(0, -1)];

// 時間の軸の下の時刻。0:00、最後の注ぎ終わり、注ぎ始め、注ぎ終わりの順に選ぶ。
function timeLabels({ label, apart }: GraphRule, place: GraphPlace, rows: readonly Pour[]): GraphLabel[] {
  const height = label * place.scale;
  const ends = lastFirst(rows).flatMap(({ end }) => (end === null ? [] : [end]));
  const seconds = [0, ...ends.slice(0, 1), ...rows.map(({ start }) => start), ...ends.slice(1)];
  return spread(seconds.map((second) => {
    const text = formatClock(second);
    const width = textWidth(text, place.scale);
    return { text, width, left: within(toX(place, second) - width / 2, place.width - width), top: place.height - height };
  }), height, apart.time);
}

// 経過時間で変わらない部分。pours は注いだ投目（用意では空）、plan は予定。
// 折れ線（curve）では planned が予定の線、poured が注ぎ終えた所までの線、labels が各投目の終わりの左上の累計湯量。
// 帯（bands）では planned が予定の帯、poured が注ぎ終えた帯、labels が帯の始まりの上の投目の番号。
export function graphParts(rule: GraphRule, place: GraphPlace, plan: readonly Pour[], pours: readonly Pour[]) {
  const { label, apart, mark } = rule;
  const height = label * place.scale;
  const times = timeLabels(rule, place, plan.length > 0 ? plan : pours);
  if (isCurve(plan)) {
    const ends = plan.flatMap(({ end, water }) => (end === null || water === null ? [] : [{ second: end, water }]));
    const labels = toPoints(rule, place, plan, ends).map(({ x, y }, index): GraphLabel => {
      const text = `${ends[index].water}${index === ends.length - 1 ? ' g' : ''}`;
      const width = textWidth(text, place.scale);
      return { text, width, left: within(x - width, place.width - width), top: Math.max(0, y - height - mark) };
    });
    return {
      kind: 'curve' as const, times, labels: spread(lastFirst(labels), height, apart.water),
      planned: toPoints(rule, place, plan, pouredSpots(plan)), poured: toPoints(rule, place, plan, pouredSpots(pours)),
    };
  }
  const rows = [...plan, ...pours.slice(plan.length)];
  const labels = rows.map(({ start }, index): GraphLabel => {
    const text = String(index + 1);
    const width = textWidth(text, place.scale);
    return { text, width, left: within(toX(place, start), place.width - width), top: 0 };
  });
  return {
    kind: 'bands' as const, times, labels: spread(lastFirst(labels), height, apart.water),
    planned: plan.map(({ start, end }) => toBand(rule, place, start, end ?? start)),
    poured: pours.flatMap(({ start, end }) => (end === null ? [] : [toBand(rule, place, start, end)])),
  };
}

// 経過時間で動く部分。折れ線では、注ぎ終えた所から、いまの位置（最後の点）まで。
export const currentPath = (rule: GraphRule, place: GraphPlace, plan: readonly Pour[], pours: readonly Pour[], elapsed: number) =>
  toPoints(rule, place, plan, currentSpots(plan, pours, elapsed));

// 帯では、注いでいる投目の、注ぎ始めからいまの位置まで。注いでいなければ null。
export function currentBand(rule: GraphRule, place: GraphPlace, pours: readonly Pour[], elapsed: number): Band | null {
  const last = pours.at(-1);
  return last && last.end === null ? toBand(rule, place, last.start, Math.max(elapsed, last.start)) : null;
}

// 投目ごとの読み上げ。注いだ投目は「n 投目」、まだの投目は「n 投目の予定」。まだ注ぎ終えていない投目には、いつ、どこまで注ぐかの予定を添える。live は計測が進んでいること。
export function spokenPours(plan: readonly Pour[], pours: readonly Pour[], live: boolean): { label: string; value: string }[] {
  return [...pours, ...plan.slice(pours.length)].map((written, index) => {
    const poured = index < pours.length;
    const pour = written.end === null ? { ...written, water: plan[index]?.water ?? written.water } : written;
    const end = live && poured && written.end === null ? plan[index]?.end ?? null : null;
    return { label: `${index + 1} 投目${poured ? '' : 'の予定'}`, value: `${spokenPour(pour)}${end === null ? '' : `、注ぎ終わりの予定 ${formatClock(end)}`}` };
  });
}
