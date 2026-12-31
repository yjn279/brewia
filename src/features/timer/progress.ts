import type { Pour } from '@/domain/types';

/** 予定がないときに、線が 1 周する秒。 */
const CYCLE_SEC = 60;

/** 輪の線の区間。1 周を 1 とし、真上から時計回りに測る。 */
export type RingArc = { from: number; to: number };

/** 計測中の輪。arc は線（出さなければ null）、water はいま目安にする累計の g（予定がなければ null）。 */
export type TimerRing = { phase: 'pour' | 'wait'; arc: RingArc | null; water: number | null };

/**
 * 投目の記録 pours、投目の予定 plan（なければ空）、経過ミリ秒 elapsed から、いまの輪を決める。
 * 注いでいる間の線は、記録した注ぎ始めから予定の注ぎ終わり（なければ次の注ぎ始め）へ向けて満ちる。
 * 待っている間の線は、記録した注ぎ終わりから次の予定の注ぎ始めへ向けて、真上の端を残して減る。
 * 予定を過ぎたら、満ちたまま、空のままにする。予定がないときと、行き先の予定がなく注いでいるときは、60 秒で 1 周する。
 * 記録する秒は丸めるので、経過時間が記録より手前のときは、記録の時点として扱う。
 */
export function timerRing(pours: readonly Pour[], plan: readonly Pour[], elapsed: number): TimerRing {
  const last = pours.at(-1);
  if (!last) throw new RangeError('投目がありません');
  const pouring = last.end === null;
  const index = pours.length - 1;
  const since = last.end ?? last.start;
  const target = pouring ? plan[index]?.end ?? plan[index + 1]?.start : plan[index + 1]?.start;
  const passed = Math.max(elapsed / 1000 - since, 0);
  const cycle = (passed % CYCLE_SEC) / CYCLE_SEC;
  let arc: RingArc | null = null;
  if (target !== undefined) {
    const progress = target > since ? Math.min(passed / (target - since), 1) : 1;
    arc = pouring ? { from: 0, to: progress } : { from: progress, to: 1 };
  } else if (pouring || plan.length === 0) {
    arc = { from: 0, to: cycle };
  }
  return { phase: pouring ? 'pour' : 'wait', arc, water: plan[pouring ? index : index + 1]?.water ?? null };
}

/** 投目の丸 1 つ。done は注いだ投、current はいまの投（横に長い丸）、upcoming はこれからの投。 */
export type PourDot = 'done' | 'current' | 'upcoming';

/**
 * 投目の丸の並び。数は、予定と注いだ数の多いほう。いまの投は、最後に注ぎ始めた投で、待っている間も変わらない。
 * 予定の投をすべて注ぎ終えたら、いまの投はない。
 */
export function pourDots(pours: readonly Pour[], plan: readonly Pour[]): PourDot[] {
  const finished = plan.length > 0 && pours.length >= plan.length && pours.at(-1)?.end !== null;
  return Array.from({ length: Math.max(pours.length, plan.length) }, (_, index) => {
    if (!finished && index === pours.length - 1) return 'current';
    return index < pours.length ? 'done' : 'upcoming';
  });
}

/**
 * 区間 arc の線を、View で描くための角度と位置。size は線の外側の直径、width は線の太さ。
 * turn は線の始点の角度。first は始点から半周まで、second は半周を超えた分の角度。
 * caps は、線の上に重ねる丸の中心（左上が原点）。線の両端と、半周を超える線では、左右の半分の切り口が合う始点から 180 度の所（切り口の端がぼけて下地が透けるのを隠す）。
 */
export function arcShape({ from, to }: RingArc, size: number, width: number) {
  const sweep = (to - from) * 360;
  const radius = (size - width) / 2;
  const cap = (turns: number) => ({
    x: size / 2 + radius * Math.sin(turns * 2 * Math.PI),
    y: size / 2 - radius * Math.cos(turns * 2 * Math.PI),
  });
  const second = Math.max(sweep - 180, 0);
  return { turn: from * 360, first: Math.min(sweep, 180), second, caps: [cap(from), cap(to), ...(second > 0 ? [cap(from + 0.5)] : [])] };
}
