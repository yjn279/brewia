/** 日付と時刻を端末の現地時刻で示す。日付は、今年なら年を省き「12/20」、年が違えば「2025/12/20」。spokenDate は読み上げの日時。 */
export function datesOf(timestamp: number, now: number = Date.now()): { date: string; time: string; spokenDate: string } {
  const date = new Date(timestamp);
  const today = new Date(now);
  if (!Number.isFinite(date.getTime())) throw new RangeError('日時が正しくありません。');
  if (!Number.isFinite(today.getTime())) throw new RangeError('現在の日時が正しくありません。');
  const pad = (value: number) => String(value).padStart(2, '0');
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const sameYear = year === today.getFullYear();
  return {
    date: `${sameYear ? '' : `${year}/`}${month}/${day}`,
    time,
    spokenDate: `${sameYear ? '' : `${year}年`}${month}月${day}日 ${time}`,
  };
}
