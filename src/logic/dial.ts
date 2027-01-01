import type { Pour } from '@/domain/types';
import { POUR_STEP_SEC } from './pours';
import { formatClock } from './timer';

/** ダイヤルで決める数字の種類。duration は総抽出時間、pourTime は投目の時刻（どちらも秒）、pourWater は累計湯量。 */
export type DialKind = 'beanWeight' | 'waterWeight' | 'grind' | 'waterTemp' | 'duration' | 'pourTime' | 'pourWater'

/**
 * 目盛りの設定。目盛りは min から max まで step おきに並ぶ。
 * major は数字を添える太い目盛りの間隔で、値が major の倍数の目盛りを太く、その半分の倍数の目盛りを中間の長さにする。min・max と major の半分は step の倍数。
 * unit は読み上げの単位で、null は秒を「分:秒」で示し「分・秒」で読む。
 * direct は数字のキーボードで直接打てる範囲と精度で、null は打てない。打てる範囲は direct.min から max まで、精度は direct.step。目盛りとは別に持つ。
 */
export type DialSpec = { min: number; max: number; step: number; major: number; unit: string | null; direct: { min: number; step: number } | null }

/** 総抽出時間と投目の時刻の目盛り。上限は、刻みに乗る 99:55。 */
const time: DialSpec = { min: 0, max: 5995, step: POUR_STEP_SEC, major: 30, unit: null, direct: null };

export const dialSpecs: Record<DialKind, DialSpec> = {
  beanWeight: { min: 0.5, max: 100, step: 0.5, major: 5, unit: 'グラム', direct: { min: 0.1, step: 0.1 } },
  waterWeight: { min: 5, max: 1000, step: 5, major: 50, unit: 'グラム', direct: { min: 1, step: 1 } },
  grind: { min: 0, max: 500, step: 1, major: 10, unit: 'クリック', direct: null },
  waterTemp: { min: 1, max: 100, step: 1, major: 10, unit: '度', direct: null },
  duration: time,
  pourTime: time,
  pourWater: { min: 1, max: 1000, step: 1, major: 10, unit: 'グラム', direct: null },
};

/** 未入力の数字のダイヤルが目盛りを置き、目盛りに触れると入る、始まりの値。投目の数字は、前後の投目から pourEndStart と pourWaterStart で決める。 */
export const dialStarts = { beanWeight: 15, waterWeight: 250, grind: 20, waterTemp: 90, duration: 180 } as const satisfies Partial<Record<DialKind, number>>;

/** 注ぎ始めから注ぎ終わりまでの、始まりの値の秒数。 */
const POUR_LENGTH_SEC = 30;

/** 未記録の注ぎ終わりの、始まりの値。注ぎ始め start の 30 秒後で、次の投目の注ぎ始め nextStart（なければ null）を超えない。 */
export function pourEndStart(start: number, nextStart: number | null): number {
  const end = start + POUR_LENGTH_SEC;
  return nextStart === null ? end : Math.max(start, Math.min(end, nextStart));
}

/** 末尾に足す投目。注ぎ始めは、前の投目 last の注ぎ終わり（未記録なら、その始まりの値）。注ぎ終わりと累計湯量は、計っていないので未記録。 */
export function addedPour(last: Pour): Pour {
  return { start: last.end ?? pourEndStart(last.start, null), end: null, water: null };
}

/** 途中の投目の累計湯量を計算で決めるときの刻み（g）。 */
export const POUR_WATER_STEP = 5;

/**
 * 未入力の累計湯量の、始まりの値。waters は投目ごとの累計湯量（未入力は null）、index はその投目（0 始まり）、waterWeight は湯量（未入力なら湯量の始まりの値を使う）。
 * 最後の投目は湯量。途中の投目は、前に入力のある投目（なければ 0 g）から、後に入力のある投目（なければ最後の投目の湯量）までを等分した、5 g 単位の値。
 */
export function pourWaterStart(waters: readonly (number | null)[], index: number, waterWeight: number | null): number {
  if (!(index in waters)) throw new RangeError('投目がありません');
  const before = waters.findLastIndex((water, at) => at < index && water !== null);
  const after = waters.findIndex((water, at) => at > index && water !== null);
  const from = waters[before] ?? 0;
  const to = Math.max(from, waters[after] ?? waterWeight ?? dialStarts.waterWeight);
  const end = after === -1 ? waters.length - 1 : after;
  if (end === index) return to;
  const share = from + ((to - from) * (index - before)) / (end - before);
  const rounded = Math.round(share / POUR_WATER_STEP) * POUR_WATER_STEP;
  return Math.max(dialSpecs.pourWater.min, from, Math.min(rounded, to));
}

/** 端から端までの目盛りの間の数（目盛りは 1 つ多い）。 */
export function dialSpan({ min, max, step }: DialSpec): number {
  return Math.round((max - min) / step);
}

/** 値が min から何目盛り目にあたるか。範囲の外の値も、目盛りの並びをそのまま延ばした位置にする。 */
function rawPosition(spec: DialSpec, value: number): number {
  if (!Number.isFinite(value)) throw new RangeError('ダイヤルの値が数値ではありません');
  return (value - spec.min) / spec.step;
}

/** 値の位置。min の目盛りを 0 とし、1 目盛りを 1 とする。刻みに乗らない値は目盛りの間になり、範囲の外の値は端に寄せる。 */
export function dialPosition(spec: DialSpec, value: number): number {
  return Math.min(Math.max(rawPosition(spec, value), 0), dialSpan(spec));
}

/** 位置に最も近い目盛りの値。範囲の外の位置は端の目盛りの値。 */
export function dialValue(spec: DialSpec, position: number): number {
  const index = Math.min(Math.max(Math.round(position), 0), dialSpan(spec));
  // 小数の刻みを足し重ねた誤差（0.1 × 3 = 0.30000000000000004 など）を落とす。
  return Number((spec.min + index * spec.step).toPrecision(12));
}

/**
 * 値から 1 目盛りだけ増やす（direction が 1）か減らした（−1）値。刻みに乗らない値は、その向きの隣の目盛りの値になる。
 * 端とその先の値は、外へはそのまま変わらず、内へは端から数える。
 */
export function turnDial(spec: DialSpec, value: number, direction: 1 | -1): number {
  const position = rawPosition(spec, value);
  if (direction > 0 ? position >= dialSpan(spec) : position <= 0) return value;
  // 刻みに乗っている値の割り算の誤差で、隣の目盛りを飛ばしたり同じ目盛りに留まったりしない。
  const nearest = Math.round(position);
  const from = Math.abs(position - nearest) < 1e-6 ? nearest : position;
  return dialValue(spec, direction > 0 ? Math.floor(from) + 1 : Math.ceil(from) - 1);
}

/** 隣り合う太い目盛りの間の、目盛りの間の数。目盛りの並びは、この数ごとに同じ形になる。 */
export function dialCycle({ major, step }: DialSpec): number {
  return Math.round(major / step);
}

/** 太い目盛りから order 番目（左は負）の目盛りの長さの種類。 */
export function dialTick(spec: DialSpec, order: number): 'major' | 'half' | 'minor' {
  const cycle = dialCycle(spec);
  if (order % cycle === 0) return 'major';
  return (order * 2) % cycle === 0 ? 'half' : 'minor';
}

/** 値に最も近い太い目盛りの値。範囲の外の値は、端の目盛りに最も近いもの。太い目盛りは、min より小さい 0 を含む。 */
export function nearestMajor(spec: DialSpec, value: number): number {
  return Math.round(dialValue(spec, dialPosition(spec, value)) / spec.major) * spec.major;
}

/** 目盛りに添える数字（「250」「1:30」）。 */
export function dialText({ unit }: DialSpec, value: number): string {
  return unit === null ? formatClock(value) : String(value);
}

/** 値の読み上げ（「250 グラム」「3 分 5 秒」）。 */
export function spokenDial({ unit }: DialSpec, value: number): string {
  if (unit !== null) return `${value} ${unit}`;
  const minutes = Math.floor(value / 60);
  return minutes === 0 ? `${value} 秒` : `${minutes} 分 ${value % 60} 秒`;
}

/** 未入力の数字の読み上げ。 */
export function unsetText(kind: DialKind): string {
  return kind === 'duration' ? '未計測' : '未設定';
}

/** 直接打てる値の小数点以下の桁数。 */
export function directDecimals({ step }: { step: number }): number {
  return (String(step).split('.')[1] ?? '').length;
}

/** 直接打った文字から、数字と小数点以外と、精度より細かい桁を落とす。小数点は精度が整数なら打てない。 */
export function sanitizeDirect({ direct }: DialSpec, text: string): string {
  if (direct === null) throw new RangeError('直接打てない数字です');
  const decimals = directDecimals(direct);
  const [whole = '', ...rest] = text.replace(/[^0-9.]/g, '').split('.');
  return decimals === 0 || rest.length === 0 ? whole : `${whole}.${rest.join('').slice(0, decimals)}`;
}

/** 直接打った文字の値。打てる範囲の外や、数字でない文字は null。 */
export function parseDirect(spec: DialSpec, text: string): number | null {
  const clean = sanitizeDirect(spec, text);
  const value = clean === '' || clean === '.' ? NaN : Number(clean);
  return Number.isFinite(value) && value >= (spec.direct?.min ?? Infinity) && value <= spec.max ? value : null;
}
