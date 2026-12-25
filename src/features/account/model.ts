import type { Provider, SyncStatus } from '@/db';
import { datesOf } from '@/logic/dates';

export const PROVIDER_NAMES: Record<Provider, string> = { apple: 'Apple', google: 'Google' };

/** 「ログイン」の欄の右に出す、送れていない件数か、最後に同期した時刻。今日でなければ日付にする。 */
export function syncNote({ unsent, syncedAt }: SyncStatus, now: number = Date.now()): string {
  if (unsent > 0) return `未送信 ${unsent} 件`;
  if (syncedAt === null) return '';
  const { date, time } = datesOf(syncedAt, now);
  return `${date === datesOf(now, now).date ? time : date} に同期`;
}

/** サーバーにある記録の件数。1 件もない種類は省き、どれもなければ空。 */
export const storedText = ({ beans, brews, presets }: SyncStatus): string => [
  beans > 0 && `豆 ${beans} 件`, brews > 0 && `記録 ${brews} 件`, presets > 0 && `プリセット ${presets} 件`,
].filter(Boolean).join('、');

/** アカウントを削除すると、何が消えて何が残るか。 */
export function deletionText(status: SyncStatus): string {
  const stored = storedText(status);
  return `サーバーから、${stored && `${stored}と、`}人の名前をすべて消します。元に戻すことはできません。この iPhone の記録は残ります。`;
}
