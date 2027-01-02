import type { Pour } from '@/domain/types';

/** 計測中の輪と下の面。arc は線の長さで、1 周を 1 とし、真上から時計回りに伸びる（出さなければ null）。water はいま目安にする累計の g、target は行き先の予定の秒（どちらも予定がなければ null）。 */
export type TimerRing = { phase: 'pour' | 'wait'; arc: number | null; water: number | null; target: number | null };

/**
 * 投目の記録 pours、投目の予定 plan（なければ空）、経過ミリ秒 elapsed から、いまの輪を決める。
 * 行き先は、注いでいる間は予定の注ぎ終わり（なければ次の注ぎ始め）、待っている間は次の予定の注ぎ始め。
 * 線は、記録した注ぎ始め（待つ間は注ぎ終わり）から行き先へ向けて満ち、過ぎたら満ちたままにする。行き先がなければ出さない。
 * 記録する秒は丸めるので、経過時間が記録より手前のときは、記録の時点として扱う。
 */
export function timerRing(pours: readonly Pour[], plan: readonly Pour[], elapsed: number): TimerRing {
  const last = pours.at(-1);
  if (!last) throw new RangeError('投目がありません');
  const pouring = last.end === null;
  const index = pours.length - 1;
  const since = last.end ?? last.start;
  const target = (pouring ? plan[index]?.end ?? plan[index + 1]?.start : plan[index + 1]?.start) ?? null;
  const passed = Math.max(elapsed / 1000 - since, 0);
  let arc: number | null = null;
  if (target !== null) arc = target > since ? Math.min(passed / (target - since), 1) : 1;
  return { phase: pouring ? 'pour' : 'wait', arc, water: plan[pouring ? index : index + 1]?.water ?? null, target };
}

/** 行き先の秒 target までの残りの秒。seconds は時計が出している秒で、行き先を過ぎたら 0。 */
export function remainingSeconds(target: number, seconds: number): number {
  return Math.max(target - seconds, 0);
}

/** 上端の行に出す投の数。text は見える文字、spoken は読み上げ。 */
export type PourCount = { text: string; spoken: string };

/**
 * 記録 pours が空（用意）なら、予定の投の数。予定がなければ null。
 * 計測中は、いまの投（最後に注ぎ始めた投）と、全部の数（予定と注いだ数の多いほう）。予定がなければ、いまの投だけ。
 */
export function pourCount(pours: readonly Pour[], plan: readonly Pour[]): PourCount | null {
  const current = pours.length;
  if (current === 0) return plan.length === 0 ? null : { text: `${plan.length} 投`, spoken: `${plan.length} 投` };
  if (plan.length === 0) return { text: `${current} 投目`, spoken: `${current} 投目` };
  const total = Math.max(current, plan.length);
  return { text: `${current} / ${total} 投目`, spoken: `${total} 投のうち ${current} 投目` };
}

/** 投目の印 1 つ。done は注いだ投、current はいまの投（横に長い丸）、upcoming はこれからの投。 */
export type PourDot = 'done' | 'current' | 'upcoming';

/**
 * 投目の印の並び。予定がなければ空。数は、予定と注いだ数の多いほう。いまの投は、最後に注ぎ始めた投で、待っている間も変わらない。
 * 予定の投をすべて注ぎ終えたら、いまの投はない。
 */
export function pourDots(pours: readonly Pour[], plan: readonly Pour[]): PourDot[] {
  if (plan.length === 0) return [];
  const finished = pours.length >= plan.length && pours.at(-1)?.end !== null;
  return Array.from({ length: Math.max(pours.length, plan.length) }, (_, index) => {
    if (!finished && index === pours.length - 1) return 'current';
    return index < pours.length ? 'done' : 'upcoming';
  });
}

/** 印の寸法（pt）。dot は丸の直径、current はいまの投の丸の幅、gap は間。 */
export type DotSizes = { dot: number; current: number; gap: number };

/** count 個の印の並びが width に収まる寸法。収まらなければ、full の比のまま縮める。 */
export function dotSizes(count: number, width: number, full: DotSizes): DotSizes {
  const scale = Math.min(1, width / ((count - 1) * (full.dot + full.gap) + full.current));
  return { dot: full.dot * scale, current: full.current * scale, gap: full.gap * scale };
}

/**
 * 長さ arc の線を、View で描くための角度。どれも度で、真上から時計回り。
 * first は半周まで、second は半周を超えた分の角度。
 * caps は、線の上に重ねる丸の位置。線の両端と、半周を超える線では、左右の半分の切り口が合う 180 度の所（切り口の端がぼけて下地が透けるのを隠す）。
 */
export function arcShape(arc: number) {
  const sweep = arc * 360;
  const second = Math.max(sweep - 180, 0);
  return { first: Math.min(sweep, 180), second, caps: [0, sweep, ...(second > 0 ? [180] : [])] };
}
