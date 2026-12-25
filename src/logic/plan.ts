import type { Pour } from '@/domain/types';
import { dialSpecs, POUR_WATER_STEP, spokenDial } from './dial';
import { nextPourStep, POUR_STEP_SEC, pourIssue } from './pours';

/**
 * プリセットの投目の予定を、いまの湯量に合わせる。from はプリセットの湯量、to はいまの湯量。
 * 累計湯量を湯量と同じ割合で変え、5 g 単位（4:6 では 1 g 単位）に丸める。プリセットの湯量と同じだった値は、いまの湯量にぴったり合わせる。
 * どちらかの湯量が未入力か、湯量が同じなら、割合は変えない。どの場合も、いまの湯量を超える値は、いまの湯量にする。
 * 割合はいつもプリセットの値から計算するので、湯量を変えて戻しても、ずれが積もらない。
 */
export function planPours(pours: readonly Pour[], from: number | null, to: number | null): Pour[] {
  if (to === null) return [...pours];
  // 4:6 の境界が 5 g 単位の丸めで消えないように、提案と同じ精度で合わせる。
  if (from !== to && pours.length === 5) {
    const curve = pourCurve(pours, from);
    if (curve && transferEnd(curve) === 2) {
      const scaled = adjustPours(curve, curve.seconds, to, 0);
      if (scaled) return scaled;
    }
  }
  return pours.map((pour) => (pour.water === null ? pour : { ...pour, water: Math.min(scaleWater(pour.water, from, to), to) }));
}

function scaleWater(water: number, from: number | null, to: number): number {
  if (from === null || from === to) return water;
  if (water === from) return to;
  return Math.max(dialSpecs.pourWater.min, Math.round((water * to) / from / POUR_WATER_STEP) * POUR_WATER_STEP);
}

/**
 * 投目のボタンが次に記録するところの、予定の読み上げ。「1 分 30 秒、累計 250 グラムまで」。時刻は、次に押すのが注ぎ始めなら注ぎ始め、注ぎ終わりなら注ぎ終わりの予定。
 * 未入力のところは省き、伝えることがなければ undefined。
 */
export function spokenPlan(pours: readonly Pour[], plan: readonly Pour[]): string | undefined {
  const { number, phase } = nextPourStep(pours);
  const planned = plan[number - 1];
  if (!planned) return undefined;
  const time = planned[phase];
  const parts = [
    time !== null && spokenDial(dialSpecs.pourTime, time),
    planned.water !== null && `累計 ${spokenDial(dialSpecs.pourWater, planned.water)}まで`,
  ].filter((part) => part !== false);
  return parts.length === 0 ? undefined : parts.join('、');
}

/** 最後の注ぎ終わりと総湯量を 1 とした折れ線。各投の始点は前の終点と同じ累計で、その間は水平（休止）。 */
export type PourCurve = {
  seconds: number
  grams: number
  segments: { start: number; end: number; water: number }[]
}

/** 時刻や累計の欠けた実績、瞬間的な注湯、総量まで注いでいない記録からは予定を作らない。 */
export function pourCurve(pours: readonly Pour[], grams: number | null): PourCurve | null {
  const last = pours.at(-1);
  const seconds = last?.end;
  if (!grams || grams > dialSpecs.waterWeight.max || !seconds || seconds > dialSpecs.pourTime.max ||
      last?.water !== grams || pourIssue(pours, grams)) return null;
  const segments = [];
  let previous = 0;
  for (const { start, end, water } of pours) {
    if (end === null || end <= start || water === null || water <= previous) return null;
    segments.push({ start: start / seconds, end: end / seconds, water: water / grams });
    previous = water;
  }
  return { seconds, grams, segments };
}

/** 4:6 の 5 投では前半だけで配分を調整する。総湯量を g に丸めた誤差を許す。 */
export function transferEnd(curve: PourCurve): number {
  const { segments, grams } = curve;
  return segments.length === 5 && Math.abs(segments[1].water - 0.4) * grams <= 0.5 ? 2 : segments.length;
}

/**
 * すべての時刻を同率で伸縮し、配分は最初と最後の投の間で移す。4:6 では 2 投目の累計比率を守る。
 * 秒と g に戻すとき、注湯や休止が丸めで消える案は使わない。
 */
export function adjustPours(curve: PourCurve, seconds: number, grams: number, transfer: number): Pour[] | null {
  if (transfer && curve.segments.length < 2) return null;
  const until = transferEnd(curve);
  const time = (at: number) => seconds === curve.seconds ? Math.round(at * seconds) : Math.round(at * seconds / POUR_STEP_SEC) * POUR_STEP_SEC;
  const fourSix = until === 2 && curve.segments.length === 5;
  const result = curve.segments.map(({ start, end, water }, i) => ({
    start: time(start),
    end: time(end),
    water: i === curve.segments.length - 1 ? grams : Math.round((fourSix && i === 1 ? 0.4 : water) * grams) + (i < until - 1 ? transfer : 0),
  }));
  const lostPause = result.some(({ start }, i) =>
    start === (result[i - 1]?.end ?? 0) && curve.segments[i].start > (curve.segments[i - 1]?.end ?? 0));
  return !lostPause && pourCurve(result, grams) ? result : null;
}
