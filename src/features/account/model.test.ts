import type { SyncStatus } from '@/db';
import { deletionText, linkedText, syncNote } from './model';

const status: SyncStatus = { links: ['google'], unsent: 0, syncedAt: null, beans: 0, brews: 0, presets: 0 };
const at = (...parts: [number, number, number, number, number]) => new Date(...parts).getTime();
const now = at(2026, 11, 25, 9, 0);

describe('ログインの欄と確認の言葉', () => {
  it('送れていない件数があればそれを、なければ最後に同期した時刻を出す。今日でなければ日付にする', () => {
    expect(syncNote({ ...status, unsent: 2, syncedAt: now }, now)).toBe('未送信 2 件');
    expect(syncNote({ ...status, syncedAt: at(2026, 11, 25, 0, 5) }, now)).toBe('00:05 に同期');
    expect(syncNote({ ...status, syncedAt: at(2026, 11, 24, 21, 40) }, now)).toBe('12/24 に同期');
    expect(syncNote({ ...status, syncedAt: at(2025, 11, 25, 9, 0) }, now)).toBe('2025/12/25 に同期');
    expect(syncNote(status, now)).toBe('');
  });

  it('紐付いている相手は、紐付けた順によらず、Apple、Google の順に並べる', () => {
    expect(linkedText(status)).toBe('Google');
    expect(linkedText({ ...status, links: ['google', 'apple'] })).toBe('Apple、Google');
  });

  it('アカウントの削除の確認は、サーバーから消えるものを、1 件もない種類を省いて挙げる。どれもなければ、人の名前だけになる', () => {
    expect(deletionText({ ...status, beans: 12, brews: 128, presets: 3 })).toMatch(/^サーバーから、豆 12 件、記録 128 件、プリセット 3 件と、人の名前をすべて消します。/);
    expect(deletionText({ ...status, brews: 1 })).toMatch(/^サーバーから、記録 1 件と、人の名前をすべて消します。/);
    expect(deletionText(status)).toMatch(/^サーバーから、人の名前をすべて消します。/);
  });
});
