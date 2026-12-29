import { DatabaseSync } from 'node:sqlite';
import { SELF_ID, tasteOf } from '../domain/people';
import type { BeanInput, Brew, PresetInput, Taste } from '../domain/types';
import { shownFields } from '../components/conditions';
import { prepareTimer } from '../features/timer/model';
import { createQueue, type SqlParam } from './db';
import { createRepository, FIRST_PRESET } from './repository';
import { createSync, EVERYTHING, runSync, type Change, type SyncRequest, type SyncResponse } from './sync';
import { FIRST_PRESET_UID, initSchema } from './schema';
import { createTestDb, createTestSettings } from './testing';

// 全端末で共通の時計。呼ぶたびに 1 ミリ秒進み、どの 2 つの操作も同じ時刻にならない。
let clock = 1_800_000_000_000;

/** 約束どおりに動くサーバー。利用者 1 人ぶんで、受け取った内容が約束に合わなければ例外。 */
function createServer() {
  const records = new Map<string, Change & { seq: number }>();
  let seq = 0;
  let newest = 0;
  return {
    /** 消した印を除く、いまの中身。 */
    live: () => [...records.values()].filter(({ data }) => data !== null),
    records,
    handle(request: SyncRequest): SyncResponse {
      const { format, cursor, changes } = JSON.parse(JSON.stringify(request)) as SyncRequest;
      if (newest > format) throw new Error('409');
      if (cursor > seq || changes.length > 200 || new TextEncoder().encode(JSON.stringify(request)).length > 1_048_576) throw new Error('400');
      const news = [...records.values()].filter((record) => record.seq > cursor).map(({ seq: _, ...change }) => change);
      if (news.length > 0) return { accepted: false, cursor: seq, news, links: ['google'] };
      for (const change of changes) {
        const { uid, kind, data } = change;
        const pattern = kind === 'tastes' ? /^[0-9a-f]{32}\.([0-9a-f]{32}|self)$/ : kind === 'people' ? /^([0-9a-f]{32}|self)$/ : /^[0-9a-f]{32}$/;
        if (!pattern.test(uid)) throw new Error(`400 ${kind} ${uid}`);
        records.set(uid, { ...change, seq: seq += 1 });
        newest = format;
        // 指す先は、先に届いている
        const owners = data === null ? [] : kind === 'tastes' ? [uid.slice(0, 32), uid.slice(33)] : kind === 'brews' && data.bean !== null ? [data.bean as string] : [];
        for (const owner of owners) if (!records.has(owner)) throw new Error(`${kind} ${uid} の指す先がありません: ${owner}`);
      }
      return { accepted: true, cursor: seq, news: [], links: ['google'] };
    },
  };
}
type Server = ReturnType<typeof createServer>;

/** 端末 1 台。skew は、時計のずれ（ミリ秒）。 */
async function createDevice(skew = 0) {
  const native = new DatabaseSync(':memory:');
  native.function('unixepoch', { varargs: true }, () => ((clock += 1) + skew) / 1000);
  const db = await createTestDb(native);
  const sync = createSync(db);
  const inOrder = createQueue();
  const step = <T>(work: (target: typeof sync) => Promise<T>) => inOrder(() => work(sync));
  return {
    db,
    inOrder,
    repo: createRepository(db),
    login: () => step((s) => s.start('google')),
    absorb: (news: readonly Change[]) => step((s) => s.absorb(news)),
    logout: () => step((s) => s.stop()),
    status: () => step((s) => s.status()),
    countUnsent: () => step(async (s) => (await s.status())?.unsent ?? null),
    sync: (send: (request: SyncRequest) => SyncResponse | Promise<SyncResponse>) => runSync(step, async (request) => send(request)),
  };
}
type Device = Awaited<ReturnType<typeof createDevice>>;

const TABLES = ['people', 'beans', 'presets', 'brews', 'tastes', 'invites'];

/** バックアップから戻した端末。中身も控えも同じになる。 */
async function restore(from: Device, skew = 0): Promise<Device> {
  const device = await createDevice(skew);
  await device.db.exec('DELETE FROM people; DELETE FROM sync_records');
  for (const table of [...TABLES, 'sync_records', 'sync_state', 'sqlite_sequence']) {
    if (!TABLES.includes(table)) await device.db.exec(`DELETE FROM ${table}`);
    for (const row of await from.db.all<Record<string, SqlParam>>(`SELECT * FROM ${table} ORDER BY rowid`)) {
      await device.db.run(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`, Object.values(row));
    }
  }
  return device;
}

/** 前の版に戻してから、いまの版へ上げる。前の版のバックアップから戻した端末に、新しいアプリを入れたときと同じ。版 6 は控えを、版 7 まではプリセットの生産国を持たない。 */
async function upgrade({ db }: Device, version: 6 | 7) {
  const triggers = version === 6 ? await db.all<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'trigger'`) : [{ name: 'presets_edited' }];
  for (const { name } of triggers) await db.exec(`DROP TRIGGER ${name}`);
  await db.exec('ALTER TABLE presets DROP COLUMN country');
  await db.exec(version === 6 ? 'DROP TABLE sync_records; DROP TABLE sync_state' : 'CREATE TRIGGER presets_edited AFTER UPDATE ON presets BEGIN SELECT 1; END');
  await db.exec(`PRAGMA user_version = ${version}`);
  await initSchema(db, createTestSettings());
}

/** 同期する中身のすべて。端末の中の番号は、uid に置き換える。 */
async function contentsOf({ db }: Device): Promise<Map<string, unknown>> {
  const uids = new Map((await db.all<{ kind: string; row_id: number; uid: string }>('SELECT kind, row_id, uid FROM sync_records WHERE row_id IS NOT NULL')).map(({ kind, row_id, uid }) => [`${kind} ${row_id}`, uid]));
  const contents = new Map<string, unknown>();
  for (const kind of ['people', 'beans', 'presets', 'brews']) {
    for (const { id, bean_id, selected: _, ...data } of await db.all<Record<string, SqlParam>>(`SELECT * FROM ${kind}`)) {
      contents.set(uids.get(`${kind} ${id}`)!, kind === 'brews' ? { ...data, bean: bean_id === null ? null : uids.get(`beans ${bean_id}`) } : data);
    }
  }
  for (const { brew_id, person_id, ...data } of await db.all<Record<string, SqlParam>>('SELECT * FROM tastes')) contents.set(`${uids.get(`brews ${brew_id}`)}.${uids.get(`people ${person_id}`)}`, data);
  return contents;
}
const sorted = (contents: Map<string, unknown>) => [...contents].sort(([a], [b]) => (a < b ? -1 : 1));

/** 全端末とサーバーの中身が同じで、送るものも残っていないことを確かめる。 */
async function expectSame(server: Server, devices: readonly Device[]) {
  const first = sorted(await contentsOf(devices[0]));
  for (const device of devices) {
    expect(sorted(await contentsOf(device))).toEqual(first);
    expect(await device.countUnsent()).toBe(0);
    expect(await device.db.all(`SELECT * FROM sync_records WHERE kind = 'tastes' AND deleted = 0 AND uid NOT IN (${first.map(() => '?').join(', ')})`, first.map(([uid]) => uid))).toEqual([]);
  }
  // 消した豆を指したままの抽出は、豆なしと同じ
  const onServer = new Map(server.live().map(({ uid, data }) => [uid, data!.bean && server.records.get(data!.bean as string)!.data === null ? { ...data, bean: null } : data]));
  expect(sorted(onServer)).toEqual(first);
}

const beanOf = (name: string): BeanInput => ({ name, roaster: '', country: 'kenya', region: '', farm: '', variety: '', process: null, roast: 'light', priceJpy: null, notes: '' });
const presetOf = (name: string, grind: number | null = null, country: PresetInput['country'] = null): PresetInput => ({ name, country, beanWeight: 15, waterWeight: 250, grind, waterTemp: null, pours: [{ start: 0, end: 15, water: 60 }] });
const brewOf = (beanId: number | null, notes = '') => ({ beanId, startedAt: 1_000, durationSec: 150, beanWeight: 15.5, waterWeight: 250, grind: null, waterTemp: 92, pours: [{ start: 0, end: 20, water: 50 }], notes });

/** 種を決めれば同じ並びになる、0 以上 1 未満の乱数。 */
function randomOf(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** 最後に残るはずの中身。uid ごとの、最後に書いたメモと自分の味わい、消した記録。 */
const createLog = () => ({ created: new Set<string>(), deleted: new Set<string>(), notes: new Map<string, string>(), tastes: new Map<string, Taste | null>() });

/** 端末で、でたらめな操作を 1 つ行う。 */
async function operate({ db, repo }: Device, random: () => number, log = createLog()) {
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)];
  const uidOf = async (kind: string, id: number) => (await db.all<{ uid: string }>('SELECT uid FROM sync_records WHERE kind = ? AND row_id = ?', [kind, id]))[0].uid;
  const name = pick(['ゆい', 'けん', 'はるか', 'ゆう', '自分']);
  const mark = `${clock}`;
  const taste = random() < 0.3 ? null : { strength: pick([-1, 0, 1]), bias: pick([-1, 0, 1]) };
  const chance = random();
  const [person, bean, preset, brew] = [pick(await repo.listPeople()), pick(await repo.listBeans()), pick(await repo.listPresets()), pick(await repo.listBrews())];
  const edit = brew && { ...brew, tastes: [] };
  const own = (target: Brew) => tasteOf(target, SELF_ID);
  const actions: (() => Promise<unknown>)[] = [
    async () => log.created.add(await uidOf('beans', (await repo.createBean(beanOf(pick([mark, name])))).id)),
    () => repo.createPerson(name),
    async () => log.created.add(await uidOf('presets', (await repo.createPreset(presetOf(name, null, pick([null, 'ethiopia', 'brazil'])))).id)),
    ...[0, 1].map(() => async () => {
      const uid = await uidOf('brews', (await repo.createBrew(brewOf(bean?.id ?? null, mark))).id);
      log.created.add(uid);
      log.notes.set(uid, mark);
    }),
    () => bean && repo.updateBean(bean.id, { ...bean, notes: mark }),
    () => repo.renamePerson(person.id, person.id === SELF_ID && random() < 0.5 ? '' : name),
    () => preset && repo.updatePreset(preset.id, random() < 0.5 ? { ...preset, name } : { ...preset, grind: Number(mark) }),
    () => repo.selectPreset(preset && random() < 0.8 ? preset.id : null),
    async () => {
      if (!brew) return;
      log.notes.set(await uidOf('brews', brew.id), mark);
      await repo.updateBrew(brew.id, { ...edit, notes: mark, beanId: random() < 0.5 ? edit.beanId : bean?.id ?? null });
    },
    async () => {
      // 同じ味わいを選んでも、直したことにはならない
      if (!brew || JSON.stringify(own(brew)) === JSON.stringify(taste)) return;
      log.tastes.set(await uidOf('brews', brew.id), taste);
      await repo.updateBrew(brew.id, { ...edit, tastes: [{ personId: SELF_ID, taste }] });
    },
    () => brew && repo.updateBrew(brew.id, { ...edit, tastes: [{ personId: person.id, taste: person.id === SELF_ID ? own(brew) : taste }] }),
    async () => {
      if (!brew || person.id === SELF_ID) return;
      const id = mark.padStart(64, '0');
      await repo.saveInvite(brew.id, { personId: person.id, id, url: 'url', key: 'key', expiresAt: 1, receivedAt: 0 });
      await repo.receiveAnswer(id, { taste: { strength: 0, bias: 1 }, notes: mark, answeredAt: 1 });
    },
    async () => {
      const [kind, target] = pick([['beans', bean], ['presets', preset], ['brews', brew], ['people', person]] as const);
      if (!target || chance > 0.5 || (kind === 'people' && target.id === SELF_ID)) return;
      // 触れずに消した最初のプリセットは、ほかの端末で直した内容で戻ることがある
      const uid = await uidOf(kind, target.id);
      if (uid !== FIRST_PRESET_UID) log.deleted.add(uid);
      await { beans: repo.deleteBean, presets: repo.deletePreset, brews: repo.deleteBrew, people: repo.deletePerson }[kind](target.id);
    },
  ];
  // 同じ名前は、画面と同じく付けられない
  await pick(actions)()?.catch((cause: Error) => { if (!/Person name is taken|UNIQUE constraint failed: presets.name/.test(cause.message)) throw cause; });
}

/** 届かないか、返事が戻らないことのある通信。待つ間に、同じ端末で操作もする。 */
const flaky = (server: Server, device: Device, random: () => number, log?: ReturnType<typeof createLog>) => async (request: SyncRequest) => {
  if (random() < 0.1) throw new Error('届かない');
  if (random() < 0.2) await operate(device, random, log);
  const response = server.handle(request);
  if (random() < 0.2) await operate(device, random, log);
  if (random() < 0.2) throw new Error('返事がない');
  return response;
};
const offline = (cause: Error) => { if (!/届かない|返事がない/.test(cause.message)) throw cause; };

/** 全端末をつなぎ、送るものがなくなるまで順に同期する。 */
async function settleAll(server: Server, devices: readonly Device[]) {
  for (const device of devices) if ((await device.countUnsent()) === null) await device.login();
  for (let round = 0; round < 3; round += 1) for (const device of devices) await device.sync(server.handle);
  await expectSame(server, devices);
}

/** 消していない記録に、最後に書いた中身が残っていることを確かめる。 */
async function expectKept(device: Device, log: ReturnType<typeof createLog>) {
  const contents = await contentsOf(device) as Map<string, Record<string, unknown>>;
  for (const uid of log.created) if (!log.deleted.has(uid)) expect([uid, contents.has(uid)]).toEqual([uid, true]);
  for (const [uid, notes] of log.notes) if (!log.deleted.has(uid)) expect([uid, contents.get(uid)?.notes]).toEqual([uid, notes]);
  for (const [uid, taste] of log.tastes) if (!log.deleted.has(uid) && taste) expect([uid, contents.get(`${uid}.self`)]).toEqual([uid, { ...taste, notes: '' }]);
}

/** 消した記録と味わいが、残っていないことを確かめる。 */
async function expectDeleted(device: Device, log: ReturnType<typeof createLog>) {
  const contents = await contentsOf(device);
  for (const uid of [...log.deleted, ...[...log.tastes].filter(([, taste]) => taste === null).map(([uid]) => `${uid}.self`)]) expect([uid, contents.has(uid)]).toEqual([uid, false]);
}

const RUNS = Number(process.env.SYNC_RUNS ?? 25);
const seeds = Array.from({ length: RUNS }, (_, index) => index + Number(process.env.SYNC_SEED ?? 1));
/** 種ごとに流し、食い違った種と理由を集める。 */
async function sweep(run: (random: () => number) => Promise<void>) {
  const failures: string[] = [];
  for (const seed of seeds) await run(randomOf(seed)).catch((cause: Error) => failures.push(`種 ${seed}: ${cause.stack}`));
  if (failures.length > 0) throw new Error(`${RUNS} 回のうち ${failures.length} 回が食い違いました。\n${failures.slice(0, 2).join('\n')}`);
}

describe('でたらめな操作のあとで、全端末とサーバーがそろう', () => {
  jest.setTimeout(3_600_000);

  it('3 台で操作し、通信が落ちても、最後に書いた中身が残り、消したものは戻らない', () => sweep(async (random) => {
    const [server, log] = [createServer(), createLog()];
    const devices = [await createDevice(), await createDevice(), await createDevice()];
    for (let turn = 0; turn < 60; turn += 1) {
      const device = devices[Math.floor(random() * 3)];
      if (random() < 0.1) await device.repo.addFirstPreset();
      await operate(device, random, log);
      if ((await device.countUnsent()) === null && random() < 0.1) await device.login();
      if (random() < 0.2) await device.sync(flaky(server, device, random, log)).catch(offline);
    }
    await settleAll(server, devices);
    await expectKept(devices[0], log);
    await expectDeleted(devices[0], log);
  }));

  it('時計のずれた端末で、版 6 と版 7 からの移行、バックアップからの復元、ログアウト、別のアカウント、アプリの入れ直しを混ぜても、そろう', () => sweep(async (random) => {
    // 2 つのアカウントを行き来し、最後は 1 つ目にそろえる
    const servers = [createServer(), createServer()];
    const skew = () => Math.floor((random() - 0.5) * 7_200_000);
    const devices = [await createDevice(skew()), await createDevice(skew()), await createDevice(skew())];
    // 半分は、同じ版 6 のデータから分かれ、別々に使ったあとで版を上げた 3 台で始める
    if (random() < 0.5) {
      for (let turn = 0; turn < 15; turn += 1) await operate(devices[0], random);
      for (const index of [1, 2]) devices[index] = await restore(devices[0], skew());
      for (const device of devices) {
        for (let turn = 0; turn < 5; turn += 1) await operate(device, random);
        await upgrade(device, 6);
      }
    }
    const using = [servers[0], servers[0], servers[0]];
    for (let turn = 0; turn < 60; turn += 1) {
      const index = Math.floor(random() * 3);
      const device = devices[index];
      if (random() < 0.1) await device.repo.addFirstPreset();
      await operate(device, random);
      const chance = random();
      if (chance < 0.05) {
        const target = Math.floor(random() * 3);
        [devices[target], using[target]] = [await restore(device, skew()), using[index]];
      } else if (chance < 0.075) await device.logout();
      else if (chance < 0.1) devices[index] = await createDevice(skew());
      else if (chance < 0.13) await upgrade(device, 7);
      else if (chance < 0.2) {
        using[index] = servers[random() < 0.8 ? 0 : 1];
        await device.login();
      }
      if (random() < 0.2) {
        const send = flaky(using[index], device, random);
        await device.sync(async (request) => {
          const response = await send(request);
          if (random() < 0.1) await device.logout();
          return response;
        }).catch(offline);
      }
    }
    for (const [index, server] of using.entries()) if (server !== servers[0]) await devices[index].login();
    await settleAll(servers[0], devices);
  }));

  it('2 つのアカウントを使い分けて、通信が落ちながら 1 つにまとめても、消していない記録には、最後に書いた中身が残る', () => sweep(async (random) => {
    const [server, log] = [createServer(), createLog()];
    let other = createServer();
    const devices = [await createDevice(), await createDevice(), await createDevice()];
    const using = [server, server, other];
    for (const device of devices) await device.login();
    /** 別のアカウントの記録を取り込み、いまのアカウントへ送り終えたら、別のアカウントを消す。そこにログインしていた端末は、鍵が使えなくなる。 */
    const join = async (device: Device, send: typeof server.handle | ReturnType<typeof flaky>) => {
      const { news } = other.handle(EVERYTHING);
      await device.absorb(news);
      await device.sync(send);
      other = createServer();
      for (const [index, used] of using.entries()) {
        if (used === server) continue;
        using[index] = server;
        await devices[index].logout();
      }
    };
    for (let turn = 0; turn < 60; turn += 1) {
      const index = Math.floor(random() * 3);
      const device = devices[index];
      if (random() < 0.1) await device.repo.addFirstPreset();
      await operate(device, random, log);
      if (random() < 0.05 || (await device.countUnsent()) === null) {
        using[index] = random() < 0.5 ? server : other;
        await device.login();
      }
      if (random() < 0.2) await device.sync(flaky(using[index], device, random, log)).catch(offline);
      if (random() < 0.05 && using[index] === server) await join(device, flaky(server, device, random, log)).catch(offline);
    }
    using[0] = server;
    await devices[0].login();
    await join(devices[0], server.handle);
    await settleAll(server, devices);
    await expectKept(devices[0], log);
  }));

  it('1 台だけなら、通信が落ちても、同期で中身は何も変わらない', () => sweep(async (random) => {
    const server = createServer();
    const device = await createDevice();
    const dump = async () => Promise.all(TABLES.map((table) => device.db.all(`SELECT * FROM ${table} ORDER BY rowid`)));
    for (let turn = 0; turn < 60; turn += 1) {
      await operate(device, random);
      if (random() < 0.2 && !(await device.countUnsent())) await device.login();
      const before = await dump();
      await device.sync((request) => {
        if (random() < 0.2) throw new Error('届かない');
        const response = server.handle(request);
        if (random() < 0.4) throw new Error('返事がない');
        return response;
      }).catch(offline);
      expect(await dump()).toEqual(before);
    }
    await settleAll(server, [device]);
  }));
});

/** ログインした端末。 */
async function loggedIn(): Promise<Device> {
  const device = await createDevice();
  await device.login();
  return device;
}
const names = async ({ repo }: Device) => (await repo.listPeople()).map(({ name }) => name).sort();
const strong: Taste = { strength: 1, bias: 0 };

describe('ログインしたとき', () => {
  it('登録する前の 2 台の記録を合わせると、どちらも残り、同じ名前の人は 1 人になる', async () => {
    const server = createServer();
    const devices = [await createDevice(), await createDevice()];
    for (const { repo } of devices) {
      const person = await repo.createPerson('ゆい');
      const brew = await repo.createBrew(brewOf((await repo.createBean(beanOf('イルガチェフェ'))).id));
      await repo.updateBrew(brew.id, { ...brew, tastes: [{ personId: person.id, taste: strong }] });
    }
    await settleAll(server, devices);
    const { repo } = devices[1];
    expect(await names(devices[1])).toEqual(['', 'ゆい']);
    expect(await repo.listBeans()).toHaveLength(2);
    expect((await repo.listBrews()).map(({ tastes }) => tastes.length)).toEqual([1, 1]);
  });

  it.each([[0, 1], [1, 0]])('同じ版 6 のデータを持つ 2 台が、別々に版を上げてから使っても、二重にならずに、直した方が残る（%s 台目から同期）', async (...order) => {
    const server = createServer();
    const a = await createDevice();
    const { repo } = a;
    const [bean, friend, preset] = [await repo.createBean(beanOf('イルガチェフェ')), await repo.createPerson('ゆい'), await repo.createPreset(presetOf('いつもの'))];
    const brews = [await repo.createBrew(brewOf(bean.id, '1')), await repo.createBrew(brewOf(bean.id, '2')), await repo.createBrew(brewOf(null, '3'))];
    for (const brew of brews) await repo.updateBrew(brew.id, { ...brew, tastes: [{ personId: friend.id, taste: strong }] });
    const b = await restore(a);
    await upgrade(a, 6);
    await repo.updateBean(bean.id, { ...bean, notes: '直した豆' });
    await repo.updateBrew(brews[0].id, { ...brews[0], notes: '直したメモ', tastes: [{ personId: friend.id, taste: null }, { personId: SELF_ID, taste: strong }] });
    await repo.updatePreset(preset.id, { ...preset, name: 'アイス' });
    await repo.deleteBrew(brews[1].id);
    await repo.createBrew(brewOf(bean.id, 'a'));
    // あとから版を上げた端末の、直していない中身が勝たない
    await upgrade(b, 6);
    await b.repo.createBrew(brewOf(bean.id, 'b'));
    for (const index of order) await [a, b][index].login();
    await settleAll(server, order.map((index) => [a, b][index]));
    for (const device of [a, b]) {
      expect(await names(device)).toEqual(['', 'ゆい']);
      expect((await device.repo.listBeans()).map(({ notes }) => notes)).toEqual(['直した豆']);
      expect((await device.repo.listPresets()).map(({ name }) => name)).toEqual(['アイス']);
      expect((await device.repo.listBrews()).map(({ notes, tastes }) => [notes, tastes.map(({ personId }) => personId)]).sort()).toEqual([['3', [2]], ['a', []], ['b', []], ['直したメモ', [SELF_ID]]]);
    }
  });

  it('入れ直した端末の空の名前は、作った時刻が新しくても、名前のある方を上書きしない', async () => {
    const server = createServer();
    const old = await loggedIn();
    await old.repo.renamePerson(SELF_ID, 'ゆう');
    await old.sync(server.handle);
    const fresh = await loggedIn();
    await fresh.sync(server.handle);
    expect(await names(fresh)).toEqual(['ゆう']);
    // ログアウトして名前を空にし、ログインし直しても同じ
    await fresh.logout();
    await fresh.repo.renamePerson(SELF_ID, '');
    await settleAll(server, [fresh, old]);
    expect(await names(old)).toEqual(['ゆう']);
  });

  it('ログインしたあとに自分の名前を空にすると、ほかの端末でも空になる', async () => {
    const server = createServer();
    const devices = [await loggedIn(), await loggedIn()];
    await devices[0].repo.renamePerson(SELF_ID, 'ゆう');
    await settleAll(server, devices);
    await devices[1].repo.renamePerson(SELF_ID, '');
    await devices[1].sync(server.handle);
    await devices[0].sync(server.handle);
    expect(await names(devices[0])).toEqual(['']);
  });

  it.each([[0, 1], [1, 0]])('自分の名前が、もう 1 台のほかの人の名前と重なれば、自分の名前は変えず、ほかの人に番号を付ける（%s 台目から同期）', async (...order) => {
    const server = createServer();
    const devices = [await loggedIn(), await loggedIn()];
    const [mine, theirs] = devices;
    await mine.repo.renamePerson(SELF_ID, 'ゆう');
    const person = await theirs.repo.createPerson('ゆう');
    const brew = await theirs.repo.createBrew(brewOf(null));
    await theirs.repo.updateBrew(brew.id, { ...brew, tastes: [{ personId: person.id, taste: strong }] });
    await settleAll(server, order.map((index) => devices[index]));
    expect(await names(mine)).toEqual(['ゆう', 'ゆう 2']);
    const [{ tastes }] = await mine.repo.listBrews();
    expect(tastes).toEqual([{ personId: 2, taste: strong, notes: '' }]);
    // 名前のない自分は「自分」と出るので、「自分」という人とも重ならない
    await mine.repo.renamePerson(SELF_ID, '');
    await theirs.repo.createPerson('自分');
    await settleAll(server, order.map((index) => devices[index]));
    expect(await names(theirs)).toEqual(['', 'ゆう 2', '自分 2']);
  });

  it('同じ名前のプリセットは両方残り、選んでいるものは端末ごとに変わらない', async () => {
    const server = createServer();
    const devices = [await loggedIn(), await loggedIn()];
    for (const [index, { repo }] of devices.entries()) await repo.selectPreset((await repo.createPreset(presetOf('いつもの', index))).id);
    await settleAll(server, devices);
    for (const [index, { repo }] of devices.entries()) {
      const presets = await repo.listPresets();
      expect(presets.map(({ name }) => name).sort()).toEqual(['いつもの', 'いつもの 2']);
      expect(presets.filter(({ selected }) => selected).map(({ grind }) => grind)).toEqual([index]);
    }
  });
});

describe('最初のプリセット', () => {
  const listed = async ({ repo }: Device) => (await repo.listPresets()).map(({ id: _, selected: __, ...preset }) => preset);
  const firstOf = async ({ repo }: Device) => (await repo.listPresets()).find(({ name }) => name === FIRST_PRESET.name)!;
  /** 最初のページから始めた端末。 */
  async function started(): Promise<Device> {
    const device = await createDevice();
    await device.repo.addFirstPreset();
    return device;
  }
  /** 最初のページを見ずに使ってきた、豆と抽出のあるアカウント。 */
  async function used() {
    const [server, device] = [createServer(), await loggedIn()];
    await device.repo.createBrew(brewOf((await device.repo.createBean(beanOf('ケニア'))).id));
    await device.sync(server.handle);
    return { server, device };
  }

  it('2 台で入れてからログインしても 1 つで、どちらも選んだまま', async () => {
    const [server, devices] = [createServer(), [await started(), await started()]];
    await settleAll(server, devices);
    for (const device of devices) expect(await device.repo.listPresets()).toMatchObject([{ ...FIRST_PRESET, selected: true }]);
  });

  it('温度計のある端末と同期しても、温度計のない端末に湯温の欄は出ない', async () => {
    const [server, devices] = [createServer(), [await started(), await started()]];
    await settleAll(server, devices);
    const [owned, without] = await Promise.all(devices.map(async ({ repo }, index) => {
      const gear = { grinder: false, thermometer: index === 0 };
      const state = prepareTimer({ beans: [], brews: [], presets: await repo.listPresets(), gear }, null);
      return shownFields(state.conditions, gear, []).map(({ name }) => name);
    }));
    expect([owned, without]).toEqual([['豆量', '湯量', '湯温'], ['豆量', '湯量']]);
  });

  it('先に直した内容が、あとから入れた端末に届く', async () => {
    const [server, a] = [createServer(), await started()];
    await a.repo.updatePreset((await firstOf(a)).id, { ...FIRST_PRESET, grind: 20 });
    await a.login();
    await a.sync(server.handle);
    const b = await started();
    await settleAll(server, [b, a]);
    for (const device of [a, b]) expect(await listed(device)).toEqual([{ ...FIRST_PRESET, grind: 20 }]);
  });

  it('1 台で消すと、もう 1 台でも、あとから入れた端末でも消え、ログアウトとログインを繰り返しても戻らない', async () => {
    const [server, a, b] = [createServer(), await started(), await started()];
    await settleAll(server, [a, b]);
    await a.repo.deletePreset((await firstOf(a)).id);
    const c = await started();
    await settleAll(server, [a, b, c]);
    for (let turn = 0; turn < 2; turn += 1) {
      for (const device of [a, b, c]) {
        expect(await listed(device)).toEqual([]);
        await device.logout();
        await device.repo.addFirstPreset();
      }
      await settleAll(server, [c, a, b]);
    }
    for (const device of [a, b, c]) expect(await listed(device)).toEqual([]);
  });

  it('ログインする前に消していても、ほかの端末の触れていないものが届いて戻ることはない', async () => {
    const [server, a, b] = [createServer(), await started(), await started()];
    await b.login();
    await b.sync(server.handle);
    await a.repo.deletePreset((await firstOf(a)).id);
    await settleAll(server, [a, b]);
    for (const device of [a, b]) expect(await listed(device)).toEqual([]);
  });

  it.each([[0, 1], [1, 0]])('触れずに消した端末があっても、ほかの端末で直した内容は消えない（%s 台目から同期）', async (...order) => {
    const [server, devices] = [createServer(), [await started(), await started()]];
    const [a, b] = devices;
    await a.repo.deletePreset((await firstOf(a)).id);
    await b.repo.updatePreset((await firstOf(b)).id, { ...FIRST_PRESET, name: 'いつもの', grind: 20 });
    await settleAll(server, order.map((index) => devices[index]));
    for (const device of devices) expect(await listed(device)).toEqual([{ ...FIRST_PRESET, name: 'いつもの', grind: 20 }]);
  });

  it('触れずに消したことがサーバーに届いたあとでも、ほかの端末で直した内容は残り、消した端末にも届く。そのあとで消せば、どの端末でも消える', async () => {
    const [server, a, b] = [createServer(), await started(), await started()];
    await a.login();
    await a.sync(server.handle);
    await a.repo.deletePreset((await firstOf(a)).id);
    await a.sync(server.handle);
    expect(server.records.get(FIRST_PRESET_UID)?.data).toBeNull();
    await b.repo.updatePreset((await firstOf(b)).id, { ...FIRST_PRESET, grind: 20 });
    await settleAll(server, [b, a]);
    for (const device of [a, b]) expect(await listed(device)).toEqual([{ ...FIRST_PRESET, grind: 20 }]);
    await a.repo.deletePreset((await firstOf(a)).id);
    await settleAll(server, [a, b]);
    for (const device of [a, b]) expect(await listed(device)).toEqual([]);
  });

  it('豆か抽出のあるアカウントへログインすると、触れていないものは端末からなくなり、消した印も含めて何も送らない', async () => {
    for (const kind of ['beans', 'brews'] as const) {
      const [server, old, device] = [createServer(), await loggedIn(), await started()];
      await (kind === 'beans' ? old.repo.createBean(beanOf('ケニア')) : old.repo.createBrew(brewOf(null)));
      await old.sync(server.handle);
      await settleAll(server, [device, old]);
      expect(await listed(device)).toEqual([]);
      expect(server.records.has(FIRST_PRESET_UID)).toBe(false);
      expect(await device.db.all('SELECT * FROM sync_records WHERE uid = ?', [FIRST_PRESET_UID])).toEqual([]);
    }
  });

  it('端末からなくなっても、ほかの端末の「はじめの一杯」は消えず、あとから届けば取り込む', async () => {
    const { server, device: old } = await used();
    const [device, other] = [await started(), await started()];
    await settleAll(server, [device, old]);
    expect(await listed(device)).toEqual([]);
    // 記録のある端末のものは、触れていなくても残す
    await other.repo.createBrew(brewOf(null));
    await settleAll(server, [other, device, old]);
    for (const each of [other, device, old]) expect(await listed(each)).toEqual([FIRST_PRESET]);
    expect((await firstOf(other)).selected).toBe(true);
    expect((await firstOf(device)).selected).toBe(false);
  });

  it('アカウントに「はじめの一杯」があれば、触れていない端末の内容で上書きせず、取り除きもしない', async () => {
    const { server, device: old } = await used();
    await old.repo.addFirstPreset();
    await old.repo.updatePreset((await firstOf(old)).id, { ...FIRST_PRESET, grind: 20 });
    await old.sync(server.handle);
    const device = await started();
    await settleAll(server, [device, old]);
    for (const each of [device, old]) expect(await listed(each)).toEqual([{ ...FIRST_PRESET, grind: 20 }]);
    expect((await firstOf(device)).selected).toBe(true);
  });

  it('直したもの、豆か抽出のある端末のもの、もうサーバーにあるものは、記録が届いても残る', async () => {
    const { server, device: old } = await used();
    const edited = await started();
    await edited.repo.updatePreset((await firstOf(edited)).id, { ...FIRST_PRESET, grind: 20 });
    await settleAll(server, [edited, old]);
    expect(await listed(edited)).toEqual([{ ...FIRST_PRESET, grind: 20 }]);

    const second = await used();
    const withBean = await started();
    await withBean.repo.createBean(beanOf('ブラジル'));
    await settleAll(second.server, [withBean, second.device]);
    expect(await listed(withBean)).toEqual([FIRST_PRESET]);

    const [empty, first, later] = [createServer(), await started(), await loggedIn()];
    await first.login();
    await first.sync(empty.handle);
    await later.repo.createBrew(brewOf(null));
    await settleAll(empty, [later, first]);
    expect(await listed(first)).toEqual([FIRST_PRESET]);
  });

  it('アカウントにあるのが名前だけか、消した記録の印だけなら、残る', async () => {
    const [server, old, device] = [createServer(), await loggedIn(), await started()];
    await old.repo.renamePerson(SELF_ID, 'ゆう');
    const brew = await old.repo.createBrew(brewOf(null));
    await old.sync(server.handle);
    await old.repo.deleteBrew(brew.id);
    await old.sync(server.handle);
    await settleAll(server, [device, old]);
    for (const each of [device, old]) expect(await listed(each)).toEqual([FIRST_PRESET]);
  });

  it('届いた返事を取り込む前に通信が落ちて、送り直しても消えない', async () => {
    const [server, a, b] = [createServer(), await started(), await loggedIn()];
    await a.login();
    await expect(a.sync((request) => { server.handle(request); throw new Error('返事がない'); })).rejects.toThrow('返事がない');
    await b.repo.createBrew(brewOf(null));
    await settleAll(server, [b, a]);
    for (const device of [a, b]) expect(await listed(device)).toEqual([FIRST_PRESET]);
  });

  it('別のアカウントの記録を取り込むとき、豆か抽出のある端末のものと、もういまのアカウントにあるものは消さない', async () => {
    for (const brewed of [true, false]) {
      const { server: other } = await used();
      const [server, device, mate] = [createServer(), await started(), await loggedIn()];
      await device.login();
      if (brewed) await device.repo.createBrew(brewOf(null));
      await device.sync(server.handle);
      await mate.sync(server.handle);
      await device.absorb(other.handle(EVERYTHING).news);
      await settleAll(server, [device, mate]);
      for (const each of [device, mate]) expect(await listed(each)).toEqual([FIRST_PRESET]);
      expect((await firstOf(device)).selected).toBe(true);
    }
  });

  it('別のアカウントの記録を取り込むとき、豆も抽出もない端末の、まだ送っていないものは取り除き、何も送らない', async () => {
    const { server: other } = await used();
    const [server, device] = [createServer(), await started()];
    await device.login();
    await device.absorb(other.handle(EVERYTHING).news);
    await settleAll(server, [device]);
    expect(await listed(device)).toEqual([]);
    expect(server.records.has(FIRST_PRESET_UID)).toBe(false);
  });
});

describe('別のアカウントの記録を取り込むとき', () => {
  const allOf = (server: Server) => server.handle(EVERYTHING).news;

  it('いまのアカウントに両方の記録がそろい、同じ名前の人は 1 人になる。取り込み直しても変わらない', async () => {
    const [server, other] = [createServer(), createServer()];
    const devices = [await loggedIn(), await loggedIn()];
    for (const [index, { repo }] of devices.entries()) {
      const person = await repo.createPerson('ゆい');
      const brew = await repo.createBrew(brewOf((await repo.createBean(beanOf('イルガチェフェ'))).id));
      await repo.updateBrew(brew.id, { ...brew, tastes: [{ personId: person.id, taste: strong }] });
      await repo.createPreset(presetOf('いつもの', index));
    }
    const [a, b] = devices;
    await a.sync(server.handle);
    await b.sync(other.handle);
    for (let turn = 0; turn < 2; turn += 1) {
      await a.absorb(allOf(other));
      expect(await a.status()).toMatchObject({ syncedAt: null, beans: 0 });
      await a.sync(server.handle);
      expect(await names(a)).toEqual(['', 'ゆい']);
      expect((await a.repo.listBrews()).map(({ tastes }) => tastes.length)).toEqual([1, 1]);
      expect((await a.repo.listPresets()).map(({ name }) => name).sort()).toEqual(['いつもの', 'いつもの 2']);
      await expectSame(server, [a]);
    }
    // もう一方にいた端末がログインし直しても、増えない
    await b.logout();
    await settleAll(server, [b, a]);
    expect([await names(b), (await b.repo.listBeans()).length]).toEqual([['', 'ゆい'], 2]);
  });

  it('別のアカウントで消した記録も、いまのアカウントで使い続けていれば、消えずに残る。いまのアカウントで消した記録は、戻らない', async () => {
    const [server, other] = [createServer(), createServer()];
    const [a, b] = [await loggedIn(), await loggedIn()];
    const [kept, deleted] = [await a.repo.createBean(beanOf('ケニア')), await a.repo.createBean(beanOf('ブラジル'))];
    await a.sync(other.handle);
    await b.sync(other.handle);
    await b.repo.deleteBean((await b.repo.listBeans()).find(({ name }) => name === 'ケニア')!.id);
    await b.sync(other.handle);
    await a.login();
    await a.repo.deleteBean(deleted.id);
    await a.repo.updateBean(kept.id, { ...beanOf('ケニア'), notes: '使い続けている' });
    await a.sync(server.handle);
    await a.absorb(allOf(other));
    await settleAll(server, [a]);
    expect(await a.repo.listBeans()).toMatchObject([{ name: 'ケニア', notes: '使い続けている' }]);
  });

  it('待つ間にログアウトしていれば例外で、何も取り込まない', async () => {
    const [other, a, b] = [createServer(), await createDevice(), await loggedIn()];
    await b.repo.createBean(beanOf('ケニア'));
    await b.sync(other.handle);
    await expect(a.absorb(allOf(other))).rejects.toThrow('ログインしていません');
    expect([await a.repo.listBeans(), await a.status()]).toEqual([[], null]);
  });
});

describe('プリセットの生産国', () => {
  /** 生産国を知らない、版 7 のアプリの通信。送る写しに country がなく、届いた country を捨てる。 */
  const withoutCountry = (server: Server) => (request: SyncRequest): SyncResponse => {
    const strip = (changes: readonly Change[]) => changes.map((change) => {
      const { country: _, ...data } = change.data ?? {};
      return change.kind === 'presets' && change.data ? { ...change, data } : change;
    });
    const response = server.handle({ ...request, changes: strip(request.changes) });
    return { ...response, news: strip(response.news) };
  };
  const presetsOf = async ({ repo }: Device) => (await repo.listPresets()).map(({ name, country, grind }) => ({ name, country, grind }));
  const countriesOn = (server: Server) => server.live().filter(({ kind }) => kind === 'presets').map(({ data }) => data!.country);

  it('版 7 のアプリが直したプリセットを取り込んでも消えず、サーバーの写しにも戻り、同じやり取りを繰り返さない', async () => {
    const server = createServer();
    const [a, old, b] = [await loggedIn(), await loggedIn(), await loggedIn()];
    await a.repo.createPreset(presetOf('いつもの', 1, 'ethiopia'));
    await a.sync(server.handle);
    await old.sync(withoutCountry(server));
    expect(await presetsOf(old)).toEqual([{ name: 'いつもの', country: null, grind: 1 }]);
    const [preset] = await old.repo.listPresets();
    await old.repo.updatePreset(preset.id, { ...preset, grind: 2 });
    await old.repo.createPreset(presetOf('版 7 で登録'));
    await old.sync(withoutCountry(server));
    expect(countriesOn(server)).toEqual([undefined, undefined]);
    // 生産国のない写しから始めた端末にも、あとから届く
    await b.sync(server.handle);
    await a.sync(server.handle);
    expect(countriesOn(server)).toEqual(['ethiopia', undefined]);
    const requests: number[] = [];
    for (const device of [b, a, old, b, a, old]) await device.sync((request) => { requests.push(request.changes.length); return (device === old ? withoutCountry(server) : server.handle)(request); });
    expect(requests.reduce((sum, count) => sum + count)).toBe(0);
    for (const device of [a, b]) expect(await presetsOf(device)).toEqual([{ name: '版 7 で登録', country: null, grind: null }, { name: 'いつもの', country: 'ethiopia', grind: 2 }]);
  });

  it('版 7 のあいだに届いた生産国は、版を上げたあとの同期で届く。直した時刻は変わらない', async () => {
    const server = createServer();
    const [a, old] = [await loggedIn(), await loggedIn()];
    await a.repo.createPreset(presetOf('いつもの', 1, 'ethiopia'));
    await a.sync(server.handle);
    await old.sync(withoutCountry(server));
    const records = () => old.db.all('SELECT * FROM sync_records ORDER BY uid');
    const before = await records();
    await upgrade(old, 7);
    await settleAll(server, [old, a]);
    expect(await presetsOf(old)).toEqual([{ name: 'いつもの', country: 'ethiopia', grind: 1 }]);
    expect(await records()).toEqual(before);
  });

  it.each([[0, 1], [1, 0]])('版を上げたときに豆から入れた生産国は、ほかの端末のまだ送っていない直しに負けず、消しもしない（%s 台目から同期）', async (...order) => {
    const server = createServer();
    const [a, b] = [await loggedIn(), await loggedIn()];
    await a.repo.createBean(beanOf('いつもの'));
    await a.repo.createPreset(presetOf('いつもの', 1));
    await a.sync(server.handle);
    await b.sync(server.handle);
    const [preset] = await b.repo.listPresets();
    await b.repo.updatePreset(preset.id, { ...preset, grind: 2 });
    await upgrade(a, 7);
    expect(await a.countUnsent()).toBe(0);
    await settleAll(server, order.map((index) => [a, b][index]));
    for (const device of [a, b]) expect(await presetsOf(device)).toEqual([{ name: 'いつもの', country: 'kenya', grind: 2 }]);
  });
});

describe('記録の形の番号', () => {
  it('前の版のアプリは、選択肢を足した版が書いたあとは断られ、中身が変わらない。前の版が書いた記録は受け取れる。更新すると、続きから同期する', async () => {
    const server = createServer();
    const [a, old] = [await loggedIn(), await loggedIn()];
    const before = (request: SyncRequest) => server.handle({ ...request, format: 1 });
    const beansOn = async ({ repo }: Device) => (await repo.listBeans()).map(({ name, country }) => [name, country]).sort();
    await old.repo.createBean(beanOf('ニエリ'));
    await old.repo.createPreset(presetOf('いつもの', 1, 'kenya'));
    await old.sync(before);
    await a.sync(server.handle);
    expect(await beansOn(a)).toEqual([['ニエリ', 'kenya']]);
    expect((await a.repo.listPresets()).map(({ country }) => country)).toEqual(['kenya']);

    await a.repo.createBean({ ...beanOf('カハマルカ'), country: 'peru' });
    await a.repo.createPreset(presetOf('雲南', 1, 'china'));
    await a.sync(server.handle);
    await old.repo.createBean(beanOf('キリニャガ'));
    const contents = await contentsOf(old);
    await expect(old.sync(before)).rejects.toThrow('409');
    expect(await contentsOf(old)).toEqual(contents);
    expect(await old.countUnsent()).toBe(1);

    await settleAll(server, [old, a]);
    for (const device of [old, a]) {
      expect(await beansOn(device)).toEqual([['カハマルカ', 'peru'], ['キリニャガ', 'kenya'], ['ニエリ', 'kenya']]);
      expect((await device.repo.listPresets()).map(({ name, country }) => [name, country]).sort()).toEqual([['いつもの', 'kenya'], ['雲南', 'china']]);
    }
  });
});

describe('取り込みと送信', () => {
  /** 同じ中身を持つ、ログイン済みの 2 台。 */
  async function pair() {
    const server = createServer();
    const devices = [await loggedIn(), await loggedIn()];
    const { repo } = devices[0];
    const [bean, person, preset] = [await repo.createBean(beanOf('イルガチェフェ')), await repo.createPerson('ゆい'), await repo.createPreset(presetOf('いつもの'))];
    const brew = await repo.createBrew(brewOf(bean.id));
    await repo.updateBrew(brew.id, { ...brew, tastes: [{ personId: person.id, taste: strong }] });
    await settleAll(server, devices);
    return { server, devices, bean, person, preset, brew };
  }

  it('片方のメモと、もう片方に招待で届いた味わいは、どちらも残る', async () => {
    const { server, devices: [a, b], brew } = await pair();
    await b.repo.saveInvite(brew.id, { personId: 2, id: 'a'.repeat(64), url: 'url', key: 'key', expiresAt: 1, receivedAt: 0 });
    await b.repo.receiveAnswer('a'.repeat(64), { taste: { strength: 0, bias: 1 }, notes: '香りがいい', answeredAt: 1 });
    await a.repo.updateBrew(brew.id, { ...brew, notes: 'メモ', tastes: [{ personId: 2, taste: strong }] });
    await settleAll(server, [a, b]);
    expect(await a.repo.getBrew(brew.id)).toMatchObject({ notes: 'メモ', tastes: [{ personId: 2, taste: { strength: 0, bias: 1 }, notes: '香りがいい' }], invites: [] });
    expect((await b.repo.getBrew(brew.id))?.invites).toHaveLength(1);
  });

  it('プリセットを選び替えても、中身を変えずに保存しても、送るものはできない', async () => {
    const { server, devices: [a], person, preset, brew } = await pair();
    await a.repo.selectPreset(preset.id);
    await a.repo.updatePreset(preset.id, preset);
    await a.repo.renamePerson(person.id, person.name);
    await a.repo.updateBrew(brew.id, { ...brew, tastes: [{ personId: person.id, taste: strong }] });
    expect(await a.countUnsent()).toBe(0);
    await a.repo.updatePreset(preset.id, { ...preset, grind: 20 });
    expect(await a.countUnsent()).toBe(1);
    await a.sync(server.handle);
    expect(await a.countUnsent()).toBe(0);
  });

  it('ほかの端末で豆を消すと、その豆の抽出は送り直さずに豆なしになり、計測中の状態からも外れる', async () => {
    const { server, devices: [a, b], bean, brew } = await pair();
    await b.repo.saveTimerSession({ beanId: bean.id, startedAt: 1, beanWeight: null, waterWeight: null, grind: null, waterTemp: null, pours: [], preset: null });
    await a.repo.deleteBean(bean.id);
    expect(await a.countUnsent()).toBe(1);
    await a.sync(server.handle);
    await b.sync(server.handle);
    expect(await b.countUnsent()).toBe(0);
    expect((await b.repo.getBrew(brew.id))?.beanId).toBeNull();
    expect((await b.repo.loadTimerSession())?.beanId).toBeNull();
  });

  it('抽出か人を消すと、味わいの中身もサーバーから消える。もう 1 台が知らずに足した味わいも残らない', async () => {
    const { server, devices: [a, b], person, brew } = await pair();
    const other = await b.repo.createBrew(brewOf(null));
    await b.repo.updateBrew(other.id, { ...other, tastes: [{ personId: person.id, taste: strong }] });
    await b.repo.updateBrew(brew.id, { ...brew, tastes: [{ personId: SELF_ID, taste: strong }] });
    await a.repo.deletePerson(person.id);
    await a.repo.deleteBrew(brew.id);
    await b.sync(server.handle);
    // もう 1 台が二度と同期しなくても消える
    await a.sync(server.handle);
    expect(server.live().map(({ kind }) => kind).sort()).toEqual(['beans', 'brews', 'people', 'presets']);
    await settleAll(server, [a, b]);
  });

  it('3 台で、味わいを消す、選び直す、消す、の順に行えば、消したままになる', async () => {
    const { server, devices: [a, b], brew } = await pair();
    const c = await loggedIn();
    const choose = async ({ repo }: Device, taste: Taste | null) => {
      const [target] = await repo.listBrews();
      await repo.updateBrew(target.id, { ...target, tastes: [{ personId: SELF_ID, taste }] });
    };
    await choose(a, strong);
    await settleAll(server, [a, b, c]);
    await choose(a, null);
    await choose(c, { ...strong, bias: 1 });
    await choose(b, null);
    await settleAll(server, [a, b, c]);
    expect(tasteOf((await a.repo.getBrew(brew.id))!, SELF_ID)).toBeNull();
  });

  it('時計が戻っても、直した時刻は進む', async () => {
    const { devices: [a], bean } = await pair();
    const editedAt = async () => (await a.db.all<{ edited_at: number }>(`SELECT edited_at FROM sync_records WHERE kind = 'beans'`))[0].edited_at;
    const before = await editedAt();
    clock -= 1_000_000;
    await a.repo.updateBean(bean.id, { ...bean, notes: 'メモ' });
    clock += 1_000_000;
    expect(await editedAt()).toBe(before + 1);
  });

  it('取り込みのどの書き込みで失敗しても、例外になり、中身も控えも変わらず、次の同期で取り込める', async () => {
    const { server, devices: [a, b], bean, person, brew } = await pair();
    await a.repo.deleteBrew(brew.id);
    await a.repo.updateBean(bean.id, { ...bean, notes: 'メモ' });
    const friend = await a.repo.createPerson('けん');
    await b.repo.createPerson('けん');
    const added = await a.repo.createBrew(brewOf(bean.id));
    await a.repo.updateBrew(added.id, { ...added, tastes: [{ personId: friend.id, taste: strong }, { personId: person.id, taste: strong }] });
    await a.sync(server.handle);
    const dump = async () => Promise.all([...TABLES, 'sync_records', 'sync_state'].map((table) => b.db.all(`SELECT * FROM ${table} ORDER BY rowid`)));
    const before = await dump();
    /** failed 番目の書き込みを失敗させて同期し、書き込みの数を返す。 */
    const syncFailing = async (device: Device, failed: number) => {
      const { run } = device.db;
      let writes = 0;
      device.db.run = async (...args) => { if ((writes += 1) === failed) throw new Error('書き込めません'); return run(...args); };
      await device.sync(server.handle).finally(() => { device.db.run = run; });
      return writes;
    };
    const total = await syncFailing(await restore(b), Infinity);
    expect(total).toBeGreaterThan(15);
    for (let failed = 1; failed <= total; failed += 1) {
      await expect(syncFailing(b, failed)).rejects.toThrow('書き込めません');
      expect(await dump()).toEqual(before);
    }
    await settleAll(server, [a, b]);
  });

  it('ほかの操作と同時に始めても、取り込みは、ほかの操作のトランザクションと混ざらない', async () => {
    const { server, devices: [a, b], brew } = await pair();
    for (let index = 0; index < 20; index += 1) await a.repo.createBrew(brewOf(null, `${index}`));
    await a.sync(server.handle);
    const saves = Array.from({ length: 20 }, (_, index) => () => b.inOrder(() => b.repo.updateBrew(brew.id, { ...brew, notes: `${index}`, tastes: [{ personId: SELF_ID, taste: { strength: (index % 3) - 1, bias: 0 } }] })));
    await Promise.all([b.sync(async (request) => { await Promise.resolve(); return server.handle(request); }), ...saves.map((save) => save())]);
    await settleAll(server, [a, b]);
    expect(await a.repo.getBrew(brew.id)).toMatchObject({ notes: '19', tastes: [{ personId: 2 }, { personId: SELF_ID, taste: { strength: 0 } }] });
    expect(await a.repo.listBrews()).toHaveLength(21);
  });

  it('同期のようすは、相手、まだ送っていない件数、最後に終えた時刻と、サーバーにある件数。1 つの抽出は、味わいと合わせて 1 件に数える', async () => {
    const server = createServer();
    const device = await createDevice();
    expect(await device.status()).toBeNull();
    const bean = await device.repo.createBean(beanOf('ケニア'));
    const brew = await device.repo.createBrew(brewOf(bean.id));
    await device.repo.updateBrew(brew.id, { ...brew, tastes: [{ personId: SELF_ID, taste: strong }] });
    await device.login();
    // 自分、豆、抽出
    expect(await device.status()).toEqual({ links: ['google'], unsent: 3, syncedAt: null, beans: 0, brews: 0, presets: 0 });
    await device.sync(server.handle);
    const synced = { links: ['google'], unsent: 0, syncedAt: expect.any(Number), beans: 1, brews: 1, presets: 0 };
    expect(await device.status()).toEqual(synced);
    // 消したことを送るまでは、サーバーに残っている
    await device.repo.deleteBrew(brew.id);
    expect(await device.status()).toEqual({ ...synced, unsent: 1 });
    await device.sync(server.handle);
    expect(await device.status()).toEqual({ ...synced, brews: 0 });
    await device.logout();
    expect(await device.status()).toBeNull();
  });

  it('同期すると、紐付いている相手がいまのサーバーと同じになる', async () => {
    const [server, device] = [createServer(), await loggedIn()];
    const links = ['google', 'apple'] as const;
    await device.sync((request) => ({ ...server.handle(request), links: [...links] }));
    expect(await device.status()).toMatchObject({ links });
    await device.sync(server.handle);
    expect(await device.status()).toMatchObject({ links: ['google'] });
  });

  it('多い記録は、200 件と 1 MB を超えないように分けて送り、指す先が先に届く', async () => {
    const server = createServer();
    const device = await loggedIn();
    for (let index = 0; index < 250; index += 1) await device.repo.createBrew(brewOf(index % 50 === 0 ? (await device.repo.createBean(beanOf(`${index}`))).id : null, index < 120 ? 'あ'.repeat(6_000) : ''));
    const sizes: number[] = [];
    await device.sync((request) => { sizes.push(request.changes.length); return server.handle(request); });
    // 自分 1 人、豆 5 件、抽出 250 件
    expect(sizes.reduce((sum, size) => sum + size)).toBe(256);
    expect(sizes.length).toBe(3);
    await expectSame(server, [device]);
  });

  it('アプリを入れ直しても、サーバーの記録は消えず、ログインし直すと戻る', async () => {
    const { server, devices: [a] } = await pair();
    const before = server.live();
    const b = await createDevice();
    expect(await b.countUnsent()).toBeNull();
    await b.sync(() => { throw new Error('送ってはいけない'); });
    await b.login();
    await settleAll(server, [b, a]);
    expect(server.live()).toEqual(before);
    expect(await b.repo.listBrews()).toHaveLength(1);
  });

  it('返事を待つ間にログアウトすると、届いた記録を取り込まずに終わる', async () => {
    const { server, devices: [a, b] } = await pair();
    await a.repo.createBean(beanOf('ケニア'));
    await a.sync(server.handle);
    let requests = 0;
    await b.sync(async (request) => { requests += 1; await b.logout(); return server.handle(request); });
    expect(requests).toBe(1);
    expect((await b.repo.listBeans()).map(({ name }) => name)).not.toContain('ケニア');
    expect(await b.countUnsent()).toBeNull();
  });

  it('ログインしていなければ通信しない。通信の失敗と、続き番号の進まない返事は例外になり、送る前のまま残る', async () => {
    const device = await createDevice();
    await device.repo.createBean(beanOf('ケニア'));
    expect(await device.countUnsent()).toBeNull();
    await device.sync(() => { throw new Error('送ってはいけない'); });
    await device.login();
    await expect(device.sync(() => { throw new Error('409'); })).rejects.toThrow('409');
    await expect(device.sync(() => ({ accepted: false, cursor: 0, news: [], links: ['google'] }))).rejects.toThrow('cursor');
    await expect(device.sync(() => ({ accepted: true, cursor: 1, news: [], links: ['google'] }))).rejects.toThrow('cursor');
    // 自分と豆
    expect(await device.countUnsent()).toBe(2);
  });
});
