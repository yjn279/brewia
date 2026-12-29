import { failed } from '@/components/dialog';
import { succeeded } from '@/components/haptic';
import { currentAccount } from './account';
import { currentWork, run } from './work';

jest.mock('@/components/dialog', () => ({ failed: jest.fn() }));
jest.mock('@/components/haptic', () => ({ succeeded: jest.fn() }));
jest.mock('./account', () => ({ currentAccount: jest.fn(), useAccount: jest.fn() }));

const failure: [string, string] = ['ログアウトできませんでした', 'もう一度押してください。'];
beforeEach(() => { jest.clearAllMocks(); });

describe('画面から始めた処理', () => {
  it('終えるまで、始めたときのアカウントを持ち、次の操作を受けない。終えると知らせ、また受ける', async () => {
    const account = { links: ['google'], unsent: 0, syncedAt: 1, beans: 0, brews: 0, presets: 0 };
    jest.mocked(currentAccount).mockReturnValue(account as ReturnType<typeof currentAccount>);
    let finish = () => {};
    const first = run('signOut', () => new Promise<void>((resolve) => { finish = resolve; }), 'ログアウトしました', failure);
    jest.mocked(currentAccount).mockReturnValue(null);
    expect(currentWork()).toEqual({ operation: 'signOut', account });
    const second = jest.fn(async () => {});
    await run('delete', second, '削除しました', failure);
    expect(second).not.toHaveBeenCalled();
    expect(currentWork()).toEqual({ operation: 'signOut', account });
    finish();
    await first;
    expect(currentWork()).toBeNull();
    expect(jest.mocked(succeeded).mock.calls).toEqual([['ログアウトしました']]);
    await run('delete', second, '削除しました', failure);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('false で終えたら何も知らせず、失敗したらそのことを知らせる。どちらのあとも、また受ける', async () => {
    await run('google', async () => false, '紐付けました', failure);
    expect(failed).not.toHaveBeenCalled();
    const cause = new Error('503');
    await run('google', async () => { throw cause; }, '紐付けました', failure);
    expect(failed).toHaveBeenCalledWith(...failure, cause);
    expect(succeeded).not.toHaveBeenCalled();
    expect(currentWork()).toBeNull();
  });
});
