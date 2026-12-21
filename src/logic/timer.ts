/** 開始時刻から現在時刻までの経過ミリ秒。現在時刻が開始時刻より前（時計が戻った）なら例外。 */
export function elapsedMs(startedAt: number, now: number): number {
  if (!Number.isFinite(startedAt) || !Number.isFinite(now)) {
    throw new RangeError('時刻が数値ではありません');
  }
  if (now < startedAt) {
    throw new RangeError('現在時刻が開始時刻より前です');
  }
  return now - startedAt;
}

/** 経過秒（小数点以下は切り捨て）。計測中の時計の表示に使う。 */
export function elapsedSeconds(startedAt: number, now: number): number {
  return Math.floor(elapsedMs(startedAt, now) / 1000);
}

/** 総抽出時間（秒、四捨五入）。終了時刻と開始時刻の差。 */
export function durationSeconds(startedAt: number, endedAt: number): number {
  return Math.round(elapsedMs(startedAt, endedAt) / 1000);
}

/** 秒を「分:秒」（例 65 → "1:05"）にする。負数・非整数は例外。 */
export function formatClock(seconds: number): string {
  if (!Number.isInteger(seconds) || seconds < 0) {
    throw new RangeError('秒は 0 以上の整数で指定してください');
  }
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
