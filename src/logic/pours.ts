import type { Pour } from '@/domain/types';
import { elapsedMs, formatClock } from './timer';

/** 投目の数字。注ぎ始め・注ぎ終わり・累計湯量。 */
export type PourField = 'start' | 'end' | 'water'

/** 投目の並びの誤り。index は誤りのある投目（0 始まり）、field はその投目のどの数字の誤りか、spoken は読み上げで告げる理由。 */
export type PourIssue = { index: number; field: PourField; spoken: string }

const isSeconds = (value: number) => Number.isSafeInteger(value) && value >= 0;

/**
 * 投目の並びを検査し、最初の誤りを返す。誤りがなければ null。
 * 注ぎ始めは 0 以上の整数で減らず、前の投目の注ぎ終わり（記録があれば）以上。注ぎ終わりは注ぎ始め以上。
 * 累計湯量は 0 より大きく、値のあるものどうしで減らず、湯量が入っていればそれ以下。
 * 前後が逆の時刻は、後ろ側の数字の誤りとする。記録する秒は丸めるため、同じ秒の注ぎ始め・注ぎ終わりを許す。
 * times が false なら時刻の規則は確かめず、累計湯量だけを確かめる。保存済みの時刻を書き換えずに、累計湯量か湯量だけを書き換えるときに使う。
 */
export function pourIssue(pours: readonly Pour[], waterWeight: number | null, times = true): PourIssue | null {
  let lastStart = 0;
  let lastEnd: number | null = null;
  let lastWater: number | null = null;
  for (const [index, pour] of pours.entries()) {
    const n = index + 1;
    if (times && (!isSeconds(pour.start) || pour.start < lastStart)) {
      return { index, field: 'start', spoken: `${n} 投目の注ぎ始めは、前の投目の注ぎ始め以降の 0 以上の整数の秒にしてください。` };
    }
    if (times && lastEnd !== null && pour.start < lastEnd) {
      return { index, field: 'start', spoken: `${n} 投目の注ぎ始めを、前の投目の注ぎ終わり以降にしてください。` };
    }
    if (times && pour.end !== null && !(isSeconds(pour.end) && pour.end >= pour.start)) {
      return { index, field: 'end', spoken: `${n} 投目の注ぎ終わりは、注ぎ始め以降の整数の秒にしてください。` };
    }
    if (pour.water !== null) {
      if (!(Number.isFinite(pour.water) && pour.water > 0)) {
        return { index, field: 'water', spoken: `${n} 投目の累計湯量は 0 より大きい数で入力してください。` };
      }
      if (lastWater !== null && pour.water < lastWater) {
        return { index, field: 'water', spoken: `${n} 投目の累計湯量を、前の投目の累計湯量以上にしてください。` };
      }
      if (waterWeight !== null && pour.water > waterWeight) {
        return { index, field: 'water', spoken: `${n} 投目の累計湯量を、湯量以下にしてください。` };
      }
      lastWater = pour.water;
    }
    lastStart = pour.start;
    lastEnd = pour.end;
  }
  return null;
}

/** 誤りがあれば、その内容で例外にする。times は pourIssue と同じ。 */
export function assertPours(pours: readonly Pour[], waterWeight: number | null, times = true): void {
  const issue = pourIssue(pours, waterWeight, times);
  if (issue) throw new RangeError(issue.spoken);
}

/** 投目の読み上げ。「m:ss から m:ss」、注ぎ終わりが未記録なら「m:ss から」。累計湯量があれば「、累計 x g」を足す。 */
export function spokenPour({ start, end, water }: Pour): string {
  const span = `${formatClock(start)} から${end === null ? '' : ` ${formatClock(end)}`}`;
  return `${span}${water === null ? '' : `、累計 ${water} g`}`;
}

/** 投目のボタンが次に記録するもの。number は何投目か（1 始まり）。 */
export type PourStep = { number: number; phase: 'start' | 'end' }

/** 注いでいる投目（最後の投目の注ぎ終わりが未記録）があればその注ぎ終わり、なければ次の投目の注ぎ始め。 */
export function nextPourStep(pours: readonly Pour[]): PourStep {
  const last = pours.at(-1);
  return last && last.end === null ? { number: pours.length, phase: 'end' } : { number: pours.length + 1, phase: 'start' };
}

/** 計測の開始で記録する 1 投目の注ぎ始め。 */
export const FIRST_POUR: Readonly<Pour> = { start: 0, end: null, water: null };

/** 投目の追加で増やせる上限の数。レシピのリンクが運べる数。 */
export const POURS_MAX = 30;

/** 投目に記録する秒の刻み。 */
export const POUR_STEP_SEC = 5;

/**
 * 保存済みの並び saved から、next で時刻を書き換えたか。足した投目の時刻は書き換えに数え、末尾の投目を減らしただけなら数えない。
 * 時刻の規則を検査するかは、画面と保存の両方がこれで決める。
 */
export const pourTimesChanged = (saved: readonly Pour[], next: readonly Pour[]) =>
  next.some(({ start, end }, index) => start !== saved[index]?.start || end !== saved[index]?.end);

/**
 * 開始時刻から時刻 at までを、最も近い POUR_STEP_SEC の倍数の秒にする（ちょうど中間は切り上げ）。
 * 時刻が進めば値は減らないので、押した順に記録すれば投目の並びの規則を満たす。
 */
export function pourSeconds(startedAt: number, at: number): number {
  return Math.round(elapsedMs(startedAt, at) / (POUR_STEP_SEC * 1000)) * POUR_STEP_SEC;
}

/** 投目のボタンを押した時刻 now を、nextPourStep の示すところに記録した並びを返す。元の並びは変えない。plan は投目の予定（なければ空）。 */
export function advancePours(pours: readonly Pour[], startedAt: number, now: number, plan: readonly Pour[] = []): Pour[] {
  if (nextPourStep(pours).phase === 'end') return closePours(pours, startedAt, now, plan);
  return [...pours, { start: pourSeconds(startedAt, now), end: null, water: null }];
}

/** 時刻 at で、注いでいる投目の注ぎ終わりを記録した並びを返す。その投目に予定の累計湯量があれば、一緒に入れる。 */
export function closePours(pours: readonly Pour[], startedAt: number, at: number, plan: readonly Pour[] = []): Pour[] {
  const last = pours.at(-1);
  if (!last || last.end !== null) return [...pours];
  return [...pours.slice(0, -1), { ...last, end: pourSeconds(startedAt, at), water: plan[pours.length - 1]?.water ?? last.water }];
}
