import type { Pour } from '@/domain/types';

/** 予定がないときに、線が 1 周する秒。 */
const CYCLE_SEC = 60;

/** 計測中の輪。arc は線の長さで、1 周を 1 とし、真上から時計回りに伸びる（出さなければ null）。water はいま目安にする累計の g（予定がなければ null）。 */
export type TimerRing = { phase: 'pour' | 'wait'; arc: number | null; water: number | null };

/**
 * 投目の記録 pours、投目の予定 plan（なければ空）、経過ミリ秒 elapsed から、いまの輪を決める。
 * 注いでいる間の線は、記録した注ぎ始めから予定の注ぎ終わり（なければ次の注ぎ始め）へ向けて満ちる。
 * 待っている間の線は、記録した注ぎ終わりから次の予定の注ぎ始めへ向けて満ちる。
 * 予定を過ぎたら、満ちたままにする。予定がないときと、行き先の予定がなく注いでいるときは、60 秒で 1 周する。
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
  let arc: number | null = null;
  if (target !== undefined) arc = target > since ? Math.min(passed / (target - since), 1) : 1;
  else if (pouring || plan.length === 0) arc = cycle;
  return { phase: pouring ? 'pour' : 'wait', arc, water: plan[pouring ? index : index + 1]?.water ?? null };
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
