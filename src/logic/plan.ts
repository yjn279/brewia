import type { Pour } from '@/domain/types';
import { dialSpecs, POUR_WATER_STEP, spokenDial } from './dial';
import { nextPourStep, pourIssue } from './pours';

/**
 * プリセットの投目の予定を、いまの湯量に合わせる。from はプリセットの湯量、to はいまの湯量。
 * 累計湯量を湯量と同じ割合で変え、5 g 単位（4:6 では 1 g 単位）に丸める。プリセットの湯量と同じだった値は、いまの湯量にぴったり合わせる。
 * どちらかの湯量が未入力か、湯量が同じなら、割合は変えない。どの場合も、いまの湯量を超える値は、いまの湯量にする。
 * 割合はいつもプリセットの値から計算するので、湯量を変えて戻しても、ずれが積もらない。
 */
export function planPours(pours: readonly Pour[], from: number | null, to: number | null): Pour[] {
  if (to === null) return [...pours];
  // 4:6（5 投で、2 投目までが湯量の 4 割）の境界は、5 g 単位の丸めで消えないように、1 g 単位で合わせる。プリセットの値を 1 g 単位に丸めた誤差を許す。
  const known = from === to ? null : knownPours(pours, from);
  if (known?.length === 5 && Math.abs(known[1].water - known[4].water * 0.4) <= 0.5) {
    const scaled = scalePours(known, to).map((pour, i) => (i === 1 ? { ...pour, water: Math.round(to * 0.4) } : pour));
    if (knownPours(scaled, to)) return scaled;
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

/** 注ぎ方が分かる投目。 */
export type KnownPour = { start: number; end: number; water: number }

/** 投目の並びから注ぎ方が分かれば、その並び。時刻や累計の欠けた実績、瞬間的な注湯、湯量 grams まで注いでいない記録は、注ぎ方が分からないので null。 */
export function knownPours(pours: readonly Pour[], grams: number | null): KnownPour[] | null {
  if (!grams || grams > dialSpecs.waterWeight.max || pours.at(-1)?.water !== grams || pourIssue(pours, grams)) return null;
  const known: KnownPour[] = [];
  for (const { start, end, water } of pours) {
    if (end === null || end <= start || end > dialSpecs.pourTime.max || water === null || water <= (known.at(-1)?.water ?? 0)) return null;
    known.push({ start, end, water });
  }
  return known;
}

/** 各投の湯を同じ割合で変え、最後の累計湯量を grams にする。途中の累計湯量は 1 g 単位に丸める。 */
export function scalePours(pours: readonly KnownPour[], grams: number): KnownPour[] {
  const total = pours[pours.length - 1].water;
  return pours.map((pour) => ({ ...pour, water: pour.water === total ? grams : Math.round(pour.water * grams / total) }));
}
