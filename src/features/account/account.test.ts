import type { AppStateStatus } from 'react-native';
import type * as Dialog from '@/components/dialog';
import type * as Imports from '@/components/imports';
import type * as Store from '@/db';
import type { Change, SyncRequest } from '@/db/sync';
import type { Db } from '@/db/db';
import type * as Testing from '@/db/testing';
import { SELF_ID } from '@/domain/people';
import type * as Account from './account';
import type { Grant } from './server';

const grant: Grant = { provider: 'google', code: 'code', codeVerifier: 'verifier', redirectUri: 'com.yjn279.brewia:/oauthredirect' };
const bean = (name: string) => ({ name, roaster: '', country: null, region: '', farm: '', variety: '', process: null, roast: null, priceJpy: null, notes: '' });

/** 約束どおりに動く、1 つのアカウントのサーバー。fails があれば、どの求めにもその状態を返す。 */
function createServer() {
  const records = new Map<string, Change & { seq: number }>();
  const keys = new Set<string>();
  const paths: string[] = [];
  const state = { fails: null as number | null, issued: 0, seq: 0, wait: Promise.resolve() };
  const put = (change: Change) => records.set(change.uid, { ...change, seq: state.seq += 1 });
  const reply = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });
  async function handle(url: string, init: RequestInit): Promise<Response> {
    const path = `${init.method} ${new URL(url).pathname}`;
    paths.push(path);
    await state.wait;
    if (state.fails !== null) return reply(state.fails);
    if (path === 'POST /api/session') {
      const key = `${'a'.repeat(64)}.${String(state.issued += 1).padStart(43, 'k')}`;
      keys.add(key);
      return reply(200, { key });
    }
    const key = (init.headers as Record<string, string>).Authorization.slice('Bearer '.length);
    if (!keys.has(key)) return reply(401);
    if (path === 'DELETE /api/session') { keys.delete(key); return reply(204); }
    if (path === 'DELETE /api/account') { keys.clear(); records.clear(); return reply(204); }
    const { cursor, changes } = JSON.parse(init.body as string) as SyncRequest;
    const news = [...records.values()].filter((record) => record.seq > cursor).map(({ seq: _, ...change }) => change);
    if (news.length === 0) changes.forEach(put);
    return reply(200, { accepted: news.length === 0, cursor: state.seq, news });
  }
  return {
    state, keys, paths, handle,
    names: () => [...records.values()].filter(({ kind, data }) => kind === 'beans' && data !== null).map(({ data }) => data!.name).sort(),
    /** ほかの iPhone が豆を足した。 */
    addBean: (name: string) => put({
      uid: String(state.seq).padStart(32, '0'), kind: 'beans', editedAt: 1,
      data: { name, roaster: ' ', country: null, region: '', farm: '', variety: '', process: null, roast: null, price_jpy: null, notes: '', created_at: 1, updated_at: 1 },
    }),
  };
}

/** iPhone 1 台。db と keychain は、アプリを閉じても残る。 */
async function createPhone() {
  const { createTestDb } = jest.requireActual<typeof Testing>('@/db/testing');
  return { db: await createTestDb(), keychain: new Map<string, string>() };
}

let server: ReturnType<typeof createServer>;
let phone: { db: Db; keychain: Map<string, string> };
let app: { account: typeof Account; db: typeof Store; imports: typeof Imports; inform: jest.MockedFunction<typeof Dialog.inform>; askGoogle: jest.Mock; activate: () => void };
let stop: (() => void) | null = null;

/** 待っている処理がなくなるまで進める。 */
const settle = async () => { for (let turn = 0; turn < 40; turn += 1) await new Promise(setImmediate); };

/** アプリを開く（開き直す）。 */
async function launch() {
  stop?.();
  jest.resetModules();
  const { db, keychain } = phone;
  jest.doMock('@/db/connection', () => ({ getDb: async () => db }));
  jest.doMock('@/components/dialog', () => ({ inform: jest.fn() }));
  jest.doMock('./google', () => ({ askGoogle: jest.fn(async () => grant) }));
  jest.doMock('expo-secure-store', () => ({
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
    getItemAsync: jest.fn(async (name: string) => keychain.get(name) ?? null),
    setItemAsync: jest.fn(async (name: string, value: string) => { keychain.set(name, value); }),
    deleteItemAsync: jest.fn(async (name: string) => { keychain.delete(name); }),
  }));
  const listeners: ((next: AppStateStatus) => void)[] = [];
  const { AppState } = jest.requireActual<typeof import('react-native')>('react-native');
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => { listeners.push(listener as (next: AppStateStatus) => void); return { remove: jest.fn() }; });
  const account = jest.requireActual<typeof Account>('./account');
  app = {
    account, db: jest.requireActual<typeof Store>('@/db'), imports: jest.requireActual<typeof Imports>('@/components/imports'),
    inform: jest.requireMock<{ inform: typeof app.inform }>('@/components/dialog').inform, askGoogle: jest.requireMock<{ askGoogle: jest.Mock }>('./google').askGoogle,
    activate: () => { for (const listener of listeners) listener('active'); },
  };
  stop = account.keepSynced();
  await settle();
}
const signedIn = () => app.account.currentAccount() !== null;
const beans = async () => (await app.db.listBeans()).map(({ name }) => name).sort();

let errors: jest.SpyInstance;
beforeEach(async () => {
  server = createServer();
  global.fetch = ((url: string, init: RequestInit) => server.handle(url, init)) as typeof fetch;
  errors = jest.spyOn(console, 'error').mockImplementation(() => {});
  phone = await createPhone();
  await launch();
});
afterEach(() => {
  stop?.();
  stop = null;
  for (const call of errors.mock.calls) expect(String(call.map((part: unknown) => (part instanceof Error ? part.stack : part)))).not.toContain('kkkk');
  jest.restoreAllMocks();
});

describe('ログインしていないとき', () => {
  it('開いても、記録を書き換えても、前面に戻っても、通信しない', async () => {
    await app.db.createBean(bean('ケニア'));
    app.activate();
    await settle();
    expect(server.paths).toEqual([]);
    expect(signedIn()).toBe(false);
  });

  it('アプリを入れ直して残った鍵は、使わずに消す', async () => {
    phone.keychain.set('accountKey', 'left');
    await launch();
    expect(phone.keychain.size).toBe(0);
    expect(server.paths).toEqual([]);
  });

  it('ログインをやめると、何も変わらない', async () => {
    app.askGoogle.mockResolvedValue(null);
    expect(await app.account.signIn()).toBe(false);
    expect(server.paths).toEqual([]);
    expect(signedIn()).toBe(false);
  });

  it('サーバーがログインを受け付けなければ例外で、ログインしていないまま', async () => {
    server.state.fails = 502;
    await expect(app.account.signIn()).rejects.toThrow('502');
    expect(signedIn()).toBe(false);
    expect(phone.keychain.size).toBe(0);
  });
});

describe('ログインと同期', () => {
  it('ログインすると、両方の記録がそろう。鍵は iPhone の保管場所だけに置き、開き直しても続く', async () => {
    server.addBean('ブラジル');
    await app.db.createBean(bean('ケニア'));
    const imported = jest.fn();
    app.imports.onImported(imported);
    expect(await app.account.signIn()).toBe(true);
    expect(await beans()).toEqual(['ケニア', 'ブラジル']);
    expect(server.names()).toEqual(['ケニア', 'ブラジル']);
    expect(imported).toHaveBeenCalledTimes(1);
    expect(app.account.currentAccount()).toMatchObject({ provider: 'google', unsent: 0, beans: 2, syncedAt: expect.any(Number) });
    const [key] = server.keys;
    expect([...phone.keychain.values()]).toEqual([key]);
    expect(JSON.stringify(await phone.db.all('SELECT * FROM sync_state'))).not.toContain(key);
    await launch();
    expect(signedIn()).toBe(true);
    expect(server.paths.at(-1)).toBe('POST /api/sync');
  });

  it('保存すると送り、前面に戻ると受け取って、開いている画面に知らせる', async () => {
    await app.account.signIn();
    await app.db.createBean(bean('ケニア'));
    await settle();
    expect(server.names()).toEqual(['ケニア']);
    const imported = jest.fn();
    app.imports.onImported(imported);
    server.addBean('ブラジル');
    app.activate();
    await settle();
    expect(await beans()).toEqual(['ケニア', 'ブラジル']);
    expect(imported).toHaveBeenCalledTimes(1);
  });

  it('返事を待つ間に続けて保存しても、通信は重ならず、あとの分は 1 回にまとまる', async () => {
    await app.account.signIn();
    let release = () => {};
    server.state.wait = new Promise((resolve) => { release = resolve; });
    server.paths.length = 0;
    for (const name of ['1', '2', '3', '4', '5']) await app.db.createBean(bean(name));
    await settle();
    expect(server.paths).toHaveLength(1);
    release();
    await settle();
    expect(server.names()).toEqual(['1', '2', '3', '4', '5']);
    expect(server.paths).toHaveLength(2);
  });

  it('送るものができない書き換えでは、通信しない', async () => {
    await app.db.createBean(bean('ケニア'));
    await app.account.signIn();
    const { length } = server.paths;
    await app.db.renamePerson(SELF_ID, '');
    await settle();
    expect(server.paths).toHaveLength(length);
  });

  it('通信できなければ、知らせずに未送信のまま残し、次のきっかけで送る', async () => {
    await app.account.signIn();
    server.state.fails = 503;
    await app.db.createBean(bean('ケニア'));
    await settle();
    expect(app.account.currentAccount()).toMatchObject({ unsent: 1 });
    expect(app.inform).not.toHaveBeenCalled();
    server.state.fails = null;
    app.activate();
    await settle();
    expect(app.account.currentAccount()).toMatchObject({ unsent: 0 });
    expect(server.names()).toEqual(['ケニア']);
  });

  it('初めての同期だけができなくても、ログインは済む', async () => {
    const { handle } = server;
    server.handle = async (url, init) => (url.endsWith('sync') ? new Response(null, { status: 503 }) : handle(url, init));
    expect(await app.account.signIn()).toBe(true);
    expect(app.account.currentAccount()).toMatchObject({ unsent: 1, syncedAt: null });
  });
});

describe('計測中と、直しているあいだ', () => {
  it('届いた記録を取り込まず、終わると取り込む', async () => {
    await app.account.signIn();
    const releases = [app.imports.holdImport(), app.imports.holdImport()];
    server.addBean('ブラジル');
    app.activate();
    await settle();
    expect(await beans()).toEqual([]);
    releases[0]();
    await settle();
    expect(await beans()).toEqual([]);
    releases[1]();
    await settle();
    expect(await beans()).toEqual(['ブラジル']);
  });

  it('届いた記録がなければ、保存したものはすぐに送り、終わっても通信を増やさない', async () => {
    await app.account.signIn();
    const release = app.imports.holdImport();
    await app.db.createBean(bean('ケニア'));
    await settle();
    expect(server.names()).toEqual(['ケニア']);
    const { length } = server.paths;
    release();
    await settle();
    expect(server.paths).toHaveLength(length);
  });

  it('断られたことも、終わってから知らせる', async () => {
    await app.account.signIn();
    const release = app.imports.holdImport();
    server.keys.clear();
    app.activate();
    await settle();
    expect(app.inform).not.toHaveBeenCalled();
    expect(signedIn()).toBe(true);
    release();
    await settle();
    expect(app.inform).toHaveBeenCalledTimes(1);
    expect(signedIn()).toBe(false);
  });
});

describe('断られたとき', () => {
  it('ほかの iPhone でアカウントを削除していれば、ログアウトの状態にして知らせる。記録は残る', async () => {
    await app.db.createBean(bean('ケニア'));
    await app.account.signIn();
    server.keys.clear();
    app.activate();
    await settle();
    expect(app.inform).toHaveBeenCalledWith('ログアウトしました', expect.stringContaining('アカウントが削除されています'));
    expect(signedIn()).toBe(false);
    expect(phone.keychain.size).toBe(0);
    expect(await beans()).toEqual(['ケニア']);
  });

  it.each([[409, 'アプリを更新してください'], [413, '同期を止めました']])('%s なら「%s」と 1 回だけ知らせ、開き直すまで通信しない。未送信の件数は数え続ける', async (status, title) => {
    await app.account.signIn();
    server.state.fails = status;
    app.activate();
    await settle();
    expect(app.inform).toHaveBeenCalledWith(title, expect.any(String));
    const { length } = server.paths;
    await app.db.createBean(bean('ケニア'));
    app.activate();
    await settle();
    expect(server.paths).toHaveLength(length);
    expect(app.inform).toHaveBeenCalledTimes(1);
    expect(app.account.currentAccount()).toMatchObject({ unsent: 1 });
    server.state.fails = null;
    await launch();
    expect(server.names()).toEqual(['ケニア']);
  });
});

describe('ログアウトとアカウントの削除', () => {
  it('ログアウトすると、鍵が端末からもサーバーからも消え、記録は残り、以後は通信しない', async () => {
    await app.db.createBean(bean('ケニア'));
    await app.account.signIn();
    await app.account.signOut();
    await settle();
    expect([signedIn(), phone.keychain.size, server.keys.size]).toEqual([false, 0, 0]);
    expect(server.names()).toEqual(['ケニア']);
    const { length } = server.paths;
    await app.db.createBean(bean('ブラジル'));
    await launch();
    expect(server.paths).toHaveLength(length);
    expect(await beans()).toEqual(['ケニア', 'ブラジル']);
  });

  it('電波がなくても、端末ではログアウトできる', async () => {
    await app.account.signIn();
    server.state.fails = 503;
    await app.account.signOut();
    await settle();
    expect([signedIn(), phone.keychain.size]).toEqual([false, 0]);
    expect(app.inform).not.toHaveBeenCalled();
  });

  it('返事を待つ間にログアウトすると、断られても知らせず、届いた記録も取り込まない', async () => {
    await app.account.signIn();
    server.addBean('ブラジル');
    let release = () => {};
    server.state.wait = new Promise((resolve) => { release = resolve; });
    app.activate();
    await settle();
    await app.account.signOut();
    release();
    await settle();
    expect(app.inform).not.toHaveBeenCalled();
    expect(await beans()).toEqual([]);
    expect(signedIn()).toBe(false);
  });

  it('アカウントを削除すると、サーバーの記録が消えてログアウトし、端末の記録は残る', async () => {
    await app.db.createBean(bean('ケニア'));
    await app.account.signIn();
    expect(await app.account.deleteAccount()).toBe(true);
    expect([signedIn(), phone.keychain.size, server.names()]).toEqual([false, 0, []]);
    expect(await beans()).toEqual(['ケニア']);
  });

  it('サーバーが削除を受け付けなければ例外で、ログインしたまま同期も続く', async () => {
    await app.account.signIn();
    server.state.fails = 503;
    await expect(app.account.deleteAccount()).rejects.toThrow('503');
    server.state.fails = null;
    expect(signedIn()).toBe(true);
    await app.db.createBean(bean('ケニア'));
    await settle();
    expect(server.names()).toEqual(['ケニア']);
  });

  it('もう削除されていれば、そのことを知らせてログアウトする', async () => {
    await app.account.signIn();
    server.keys.clear();
    expect(await app.account.deleteAccount()).toBe(false);
    expect(app.inform).toHaveBeenCalledWith('ログアウトしました', expect.stringContaining('アカウントが削除されています'));
    expect(signedIn()).toBe(false);
  });

  it('すべてのデータを消去してログアウトしても、サーバーの記録は残り、ログインし直すと戻る', async () => {
    await app.db.createBean(bean('ケニア'));
    await app.account.signIn();
    await app.db.clearAll();
    await app.account.signOut();
    await settle();
    expect(server.keys.size).toBe(0);
    expect(await beans()).toEqual([]);
    await app.account.signIn();
    expect(await beans()).toEqual(['ケニア']);
  });
});

describe('鍵とデータベースの食い違い', () => {
  it('バックアップから戻した iPhone に鍵がなければ、ログアウトの状態にし、記録は残す', async () => {
    await app.db.createBean(bean('ケニア'));
    await app.account.signIn();
    phone.keychain.clear();
    const { length } = server.paths;
    await launch();
    expect(signedIn()).toBe(false);
    expect(await app.db.syncStatus()).toBeNull();
    expect(await beans()).toEqual(['ケニア']);
    expect(server.paths).toHaveLength(length);
  });

  it('鍵を読めないだけなら、ログアウトの状態にせず、前面に戻ったときに読み直す', async () => {
    await app.account.signIn();
    const { get } = phone.keychain;
    phone.keychain.get = () => { throw new Error('locked'); };
    await launch();
    expect(signedIn()).toBe(false);
    phone.keychain.get = get;
    app.activate();
    await settle();
    expect(signedIn()).toBe(true);
  });
});
