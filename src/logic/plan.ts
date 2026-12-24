import type { Pour } from '@/domain/types';
import { dialSpecs, POUR_WATER_STEP, spokenDial } from './dial';
import { nextPourStep } from './pours';

/**
 * プリセットの投目の予定を、いまの湯量に合わせる。from はプリセットの湯量、to はいまの湯量。
 * 累計湯量を湯量と同じ割合で変え、5 g 単位に丸める。プリセットの湯量と同じだった値は、いまの湯量にぴったり合わせる。
 * どちらかの湯量が未入力か、湯量が同じなら、割合は変えない。どの場合も、いまの湯量を超える値は、いまの湯量にする。
 * 割合はいつもプリセットの値から計算するので、湯量を変えて戻しても、ずれが積もらない。
 */
export function planPours(pours: readonly Pour[], from: number | null, to: number | null): Pour[] {
  if (to === null) return [...pours];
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
