import { SELF_ID } from '@/domain/people';
import type { BrewConditions, Pour, Taste } from '@/domain/types';
import { prepareTimer, type ReadyState } from '@/features/timer/model';
import { advancePours, FIRST_POUR } from '@/logic/pours';

// 案内で触る数字・時計・味わいは練習で、保存しない。値の動きは、どれもタイマーと同じ計算で決める。

// 1 ページ目に入れておく条件。
export const PRACTICE_CONDITIONS: Readonly<BrewConditions> = { beanWeight: 15, waterWeight: 250, grind: 18, waterTemp: 92 };

export type PracticePours = { startedAt: number | null; endedAt: number | null; pours: readonly Pour[] };
export const BEFORE_POURS: PracticePours = { startedAt: null, endedAt: null, pours: [] };
const POUR_LIMIT = 3;

// 投目のボタンを押した。最初は時計が動き始めて 1 投目を注ぎ始め、最後の投目を注ぎ終わると時計が止まる。
export function practicePour(state: PracticePours, now: number): PracticePours {
  if (state.endedAt !== null) return state;
  if (state.startedAt === null) return { ...state, startedAt: now, pours: [FIRST_POUR] };
  const pours = advancePours(state.pours, state.startedAt, now);
  const last = pours[POUR_LIMIT - 1];
  return { ...state, pours, endedAt: last !== undefined && last.end !== null ? now : null };
}

// 味わいを選ばずに次の一杯のページへ来たときの味わい。
const SOUR: Taste = { strength: 0, bias: -1 };

// 練習の条件と味わいを前回の一杯とみなした、次の一杯の用意。
export function practiceTimer(conditions: BrewConditions, taste: Taste | null): ReadyState {
  return prepareTimer([], [{ ...conditions, id: 0, beanId: null, startedAt: 0, durationSec: null, pours: [], notes: '', tastes: [{ personId: SELF_ID, taste: taste ?? SOUR, notes: '' }], invite: null }], null);
}

// 一緒に飲んだ人の見本。自分と同じ名前の人は出さない。
export function practiceFriends(selfName: string): { name: string; taste: Taste }[] {
  const tastes: Taste[] = [{ strength: 1, bias: 0 }, { strength: 0, bias: 1 }];
  const names = ['はるか', 'ゆい', 'りく'].filter((name) => name !== selfName);
  return tastes.map((taste, index) => ({ name: names[index], taste }));
}

// 1 文と部品の間。画面が低いときは、部品が入るまで、least を下限に詰める。
export function pageGap(room: number, wanted: number, least: number): number {
  return Math.max(least, Math.min(wanted, room));
}
