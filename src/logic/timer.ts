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

/** 「分:秒」の欄の文字。未記録（null）は空欄。 */
export function clockText(seconds: number | null): string {
  return seconds === null ? '' : formatClock(seconds);
}

/** 欄の文字が表す数字。先頭の 0 は除き、0 だけなら "0"、数字がなければ空。 */
function clockDigits(text: string): string {
  const digits = text.replace(/\D/g, '');
  if (digits === '') return '';
  return digits.replace(/^0+/, '') || '0';
}

/** 打った数字の並びを、末尾の 2 桁を秒とする「分:秒」の文字にする（"125" → "1:25"、"0" → "0:00"）。 */
function clockOf(digits: string): string {
  if (digits === '') return '';
  const padded = digits.padStart(3, '0');
  return `${padded.slice(0, -2)}:${padded.slice(-2)}`;
}

/** 打てる数字の桁数。分は 2 桁まで（99:59 まで）。 */
const CLOCK_DIGITS_MAX = 4;

/**
 * 「分:秒」の欄の文字 previous が next に書き換えられたときに、欄に出す文字を返す。打つのは数字だけ。
 * 短くなれば（消せば）末尾の数字を 1 桁消し、数字がなくなれば空欄にする。打った数字が 4 桁を超えれば previous のまま。
 */
export function typeClock(previous: string, next: string): string {
  if (next.length < previous.length) return clockOf(clockDigits(previous).slice(0, -1));
  const digits = clockDigits(next);
  return digits.length > CLOCK_DIGITS_MAX ? previous : clockOf(digits);
}

/** 「分:秒」の欄の文字を秒にする。空欄は null、形が違うか秒が 60 以上なら NaN。 */
export function parseClock(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const match = /^(\d+):(\d{2})$/.exec(trimmed);
  if (!match) return NaN;
  const minutes = Number(match[1]);
  const seconds = Number(match[2]);
  return seconds >= 60 ? NaN : minutes * 60 + seconds;
}
