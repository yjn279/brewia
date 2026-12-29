import type { SyncStatus } from '@/db';
import { deletionText, linkedText } from './model';

const status: SyncStatus = { links: ['google'], unsent: 0, syncedAt: null, beans: 0, brews: 0, presets: 0 };

describe('紐付いている相手と確認の言葉', () => {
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
