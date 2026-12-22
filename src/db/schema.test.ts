import type { Db } from './db';
import { createRepository } from './repository';
import { initSchema, SCHEMA_VERSION } from './schema';
import { createRawTestDb } from './testing';

// 版 0（ビルド 1、bb3b139 の src/db/schema.ts）の表の定義。
const V0_SCHEMA = `
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS beans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL CHECK (length(name) > 0),
      roaster TEXT NOT NULL CHECK (length(roaster) > 0),
      country TEXT,
      region TEXT NOT NULL DEFAULT '',
      farm TEXT NOT NULL DEFAULT '',
      variety TEXT NOT NULL DEFAULT '',
      process TEXT,
      roast TEXT,
      price_jpy INTEGER CHECK (price_jpy IS NULL OR price_jpy >= 0),
      notes TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS brews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bean_id INTEGER NOT NULL REFERENCES beans(id) ON DELETE CASCADE,
      started_at INTEGER NOT NULL,
      duration_sec INTEGER NOT NULL CHECK (duration_sec >= 0),
      bean_weight REAL NOT NULL CHECK (bean_weight > 0),
      water_weight REAL NOT NULL CHECK (water_weight > 0),
      grind REAL,
      water_temp REAL,
      pours TEXT NOT NULL,
      laps TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      taste_strength INTEGER CHECK (taste_strength BETWEEN -1 AND 1),
      taste_bias INTEGER CHECK (taste_bias BETWEEN -1 AND 1),
      CHECK ((taste_strength IS NULL) = (taste_bias IS NULL))
    );
    CREATE INDEX IF NOT EXISTS brews_bean_id ON brews(bean_id);
    CREATE INDEX IF NOT EXISTS brews_started_at ON brews(started_at);

    CREATE TABLE IF NOT EXISTS timer_session (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      data TEXT NOT NULL
    );
`;

// 版 1（ビルド 2、be0604c の src/db/schema.ts）の表の定義。
const V1_SCHEMA = `
  CREATE TABLE beans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL CHECK (length(name) > 0),
    roaster TEXT NOT NULL CHECK (length(roaster) > 0),
    country TEXT,
    region TEXT NOT NULL DEFAULT '',
    farm TEXT NOT NULL DEFAULT '',
    variety TEXT NOT NULL DEFAULT '',
    process TEXT,
    roast TEXT,
    price_jpy INTEGER CHECK (price_jpy IS NULL OR price_jpy >= 0),
    notes TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE brews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bean_id INTEGER REFERENCES beans(id) ON DELETE SET NULL,
    started_at INTEGER NOT NULL,
    duration_sec INTEGER NOT NULL CHECK (duration_sec >= 0),
    bean_weight REAL CHECK (bean_weight IS NULL OR bean_weight > 0),
    water_weight REAL CHECK (water_weight IS NULL OR water_weight > 0),
    grind REAL,
    water_temp REAL,
    pours TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    taste_strength INTEGER CHECK (taste_strength BETWEEN -1 AND 1),
    taste_bias INTEGER CHECK (taste_bias BETWEEN -1 AND 1),
    guests TEXT NOT NULL DEFAULT '[]',
    CHECK ((taste_strength IS NULL) = (taste_bias IS NULL))
  );
  CREATE INDEX brews_bean_id ON brews(bean_id);
  CREATE INDEX brews_started_at ON brews(started_at);
  CREATE TABLE timer_session (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    data TEXT NOT NULL
  );
`;

// 版 2 の表の定義。版 1 との違いは総抽出時間が null を許すことだけ。
const V2_SCHEMA = V1_SCHEMA.replace('duration_sec INTEGER NOT NULL CHECK (duration_sec >= 0)', 'duration_sec INTEGER CHECK (duration_sec IS NULL OR duration_sec >= 0)');

const version = async (db: Db) => (await db.all<{ user_version: number }>('PRAGMA user_version'))[0].user_version;
const foreignKeys = async (db: Db) => (await db.all<{ foreign_keys: number }>('PRAGMA foreign_keys'))[0].foreign_keys;
const schemaOf = (db: Db) => db.all<{ type: string; name: string; tbl_name: string; sql: string | null }>(`SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY name`);
const freshSchema = async () => {
  const db = createRawTestDb();
  await initSchema(db);
  return schemaOf(db);
};
const dump = async (db: Db) => ({
  version: await version(db),
  sequence: await db.all('SELECT * FROM sqlite_sequence ORDER BY name'),
  schema: await schemaOf(db),
  beans: await db.all('SELECT * FROM beans ORDER BY id'),
  brews: await db.all('SELECT * FROM brews ORDER BY id'),
  session: await db.all('SELECT * FROM timer_session'),
});

/** 版 0 のデータベース: 豆 2・抽出 3・版 0 の形の計測中の状態。 */
async function v0Database(): Promise<Db> {
  const db = createRawTestDb();
  await db.exec(V0_SCHEMA);
  await db.run(`INSERT INTO beans (id, name, roaster, country, process, roast, price_jpy, notes, created_at, updated_at)
    VALUES (1, 'ケニア', '焙煎所 A', 'kenya', 'washed', 'light', 1800, '', 100, 100), (2, 'ブラジル', '焙煎所 B', NULL, NULL, NULL, NULL, 'メモ', 200, 200)`);
  const brew = (id: number, beanId: number, startedAt: number, bw: number, ww: number, grind: number | null, temp: number | null, pours: unknown, laps: unknown, notes: string, ts: number | null, tb: number | null) =>
    db.run(`INSERT INTO brews (id, bean_id, started_at, duration_sec, bean_weight, water_weight, grind, water_temp, pours, laps, notes, taste_strength, taste_bias)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [id, beanId, startedAt, 150 + id, bw, ww, grind, temp, JSON.stringify(pours), JSON.stringify(laps), notes, ts, tb]);
  // ラップあり（並びが番号順でない）・注湯の手順あり・味わい記録済み
  await brew(1, 1, 1_000, 15, 250, 10, 92, [{ time: 0, water: 50 }, { time: 30, water: 150 }, { time: 60, water: 250 }],
    [{ number: 2, seconds: 31, water: 150 }, { number: 1, seconds: 0, water: 50 }, { number: 3, seconds: 62, water: null }], '朝の一杯', 1, -1);
  // ラップなし・注湯の手順あり・味わい未記録
  await brew(2, 1, 2_000, 16, 260, null, null, [{ time: 0, water: 60 }], [], '', null, null);
  // ラップあり・注湯の手順なし・味わい 0
  await brew(3, 2, 3_000, 12.5, 200, 3, 90, [], [{ number: 1, seconds: 5, water: null }], '', 0, 0);
  await db.run('INSERT INTO timer_session (id, data) VALUES (1, ?)', [JSON.stringify({
    beanId: 2, startedAt: 9_000, beanWeight: 15, waterWeight: 250, grind: null, waterTemp: 91,
    pours: [{ time: 0, water: 50 }], laps: [{ number: 1, seconds: 12, water: 50 }, { number: 2, seconds: 40, water: null }],
  })]);
  return db;
}

const GUESTS = [{ name: 'ゲストA', taste: { strength: -1, bias: 1 } }, { name: 'ゲストB', taste: { strength: 0, bias: 0 } }];

/** 版 1 のデータベース: 豆 2・抽出 4（番号 5 は消した後）・版 1 の形の計測中の状態。 */
async function v1Database(): Promise<Db> {
  const db = createRawTestDb();
  await db.exec(V1_SCHEMA);
  await db.exec('PRAGMA foreign_keys = ON');
  await db.run(`INSERT INTO beans (id, name, roaster, country, region, farm, variety, process, roast, price_jpy, notes, created_at, updated_at)
    VALUES (1, 'ケニア', '焙煎所 A', 'kenya', 'ニエリ', '農園', 'SL28', 'washed', 'light', 1800, '', 100, 150), (2, 'ブラジル', '焙煎所 B', NULL, '', '', '', NULL, NULL, NULL, 'メモ', 200, 200)`);
  const brew = (id: number, beanId: number | null, duration: number, bw: number | null, ww: number | null, grind: number | null, temp: number | null, pours: unknown, notes: string, ts: number | null, tb: number | null, guests: unknown) =>
    db.run(`INSERT INTO brews (id, bean_id, started_at, duration_sec, bean_weight, water_weight, grind, water_temp, pours, notes, taste_strength, taste_bias, guests)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [id, beanId, id * 1_000, duration, bw, ww, grind, temp, JSON.stringify(pours), notes, ts, tb, JSON.stringify(guests)]);
  // 豆あり・投目あり（最後の注ぎ終わりが総抽出時間を超える）・味わいとゲストあり
  await brew(1, 1, 151, 15, 250, 10, 92, [{ start: 0, end: 10, water: 50 }, { start: 30, end: 155, water: 250 }], '朝の一杯', 1, -1, GUESTS);
  // 豆なし・条件なし・投目なし・味わい未記録・総抽出時間 0
  await brew(2, null, 0, null, null, null, null, [], '', null, null, []);
  // 版 0 から移した形（注ぎ終わり未記録）・味わい 0
  await brew(3, 2, 180, 12.5, 200, 3, 90, [{ start: 5, end: null, water: null }], '', 0, 0, []);
  await brew(4, 2, 200, 16, 260, null, null, [], 'メモ\n2 行目', null, null, [GUESTS[1]]);
  await brew(5, 1, 100, 15, 250, null, null, [], '', null, null, []);
  await db.run('DELETE FROM brews WHERE id = 5');
  await db.run('INSERT INTO timer_session (id, data) VALUES (1, ?)', [JSON.stringify({
    beanId: 1, startedAt: 9_000, beanWeight: 15, waterWeight: 250, grind: null, waterTemp: 91,
    pours: [{ start: 0, end: 10, water: 50 }, { start: 30, end: null, water: null }],
  })]);
  await db.exec('PRAGMA user_version = 1');
  return db;
}

/** 版 2 のデータベース: 豆 2・抽出 4（番号 5 は消した後、総抽出時間を計っていない抽出あり）・計測中の状態。 */
async function v2Database(): Promise<Db> {
  const db = createRawTestDb();
  await db.exec(V2_SCHEMA);
  await db.exec('PRAGMA foreign_keys = ON');
  await db.run(`INSERT INTO beans (id, name, roaster, country, region, farm, variety, process, roast, price_jpy, notes, created_at, updated_at)
    VALUES (1, 'ケニア', '焙煎所 A', 'kenya', 'ニエリ', '農園', 'SL28', 'washed', 'light', 1800, '', 100, 150), (2, 'ブラジル', '焙煎所 B', NULL, '', '', '', NULL, NULL, NULL, 'メモ', 200, 200)`);
  const brew = (id: number, beanId: number | null, duration: number | null, ts: number | null, tb: number | null, guests: unknown) =>
    db.run(`INSERT INTO brews (id, bean_id, started_at, duration_sec, bean_weight, water_weight, grind, water_temp, pours, notes, taste_strength, taste_bias, guests)
      VALUES (?, ?, ?, ?, 15, 250, 10, 92, ?, ?, ?, ?, ?)`, [id, beanId, id * 1_000, duration, JSON.stringify([{ start: 0, end: 10, water: 50 }]), `メモ ${id}`, ts, tb, JSON.stringify(guests)]);
  await brew(1, 1, 151, 1, -1, GUESTS);
  await brew(2, null, null, null, null, []);
  await brew(3, 2, 0, 0, 0, [GUESTS[1]]);
  await brew(4, 1, 200, null, null, []);
  await brew(5, 1, 100, null, null, []);
  await db.run('DELETE FROM brews WHERE id = 5');
  await db.run('INSERT INTO timer_session (id, data) VALUES (1, ?)', [JSON.stringify({
    beanId: 2, startedAt: 9_000, beanWeight: 15, waterWeight: 250, grind: null, waterTemp: 91, pours: [{ start: 0, end: 10, water: 50 }],
  })]);
  await db.exec('PRAGMA user_version = 2');
  return db;
}

describe('版の管理', () => {
  it('新規のデータベースは版 3 の表で作られる', async () => {
    const db = createRawTestDb();
    await initSchema(db);
    expect(await version(db)).toBe(SCHEMA_VERSION);
    expect(SCHEMA_VERSION).toBe(3);
    const columns = (await db.all<{ name: string; notnull: number }>('PRAGMA table_info(brews)')).map((c) => `${c.name}:${c.notnull}`);
    expect(columns).toEqual(expect.arrayContaining(['bean_id:0', 'started_at:1', 'duration_sec:0', 'bean_weight:0', 'water_weight:0', 'pours:1', 'guests:1']));
    expect(columns.some((c) => c.startsWith('laps:'))).toBe(false);
    expect((await db.all<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'brews' ORDER BY name`)).map((r) => r.name))
      .toEqual(['brews_bean_id', 'brews_started_at']);
    expect(await foreignKeys(db)).toBe(1);
  });

  it('総抽出時間は null か 0 以上で、負の値は表が受け付けない', async () => {
    const db = createRawTestDb();
    await initSchema(db);
    const insert = (duration: number | null) => db.run(`INSERT INTO brews (started_at, duration_sec, pours) VALUES (1, ?, '[]')`, [duration]);
    await insert(null);
    await insert(0);
    await expect(insert(-1)).rejects.toThrow('CHECK');
    expect(await db.all('SELECT duration_sec FROM brews ORDER BY id')).toEqual([{ duration_sec: null }, { duration_sec: 0 }]);
  });

  it('版 3 で初期化しても何も変わらない', async () => {
    const db = createRawTestDb();
    await initSchema(db);
    const repo = createRepository(db);
    const bean = await repo.createBean({ name: '豆', roaster: '店', country: null, region: '', farm: '', variety: '', process: null, roast: null, priceJpy: null, notes: '' });
    await repo.createBrew({ beanId: bean.id, startedAt: 1, durationSec: 10, beanWeight: null, waterWeight: null, grind: null, waterTemp: null, pours: [], notes: '' });
    const before = await dump(db);
    await initSchema(db);
    expect(await dump(db)).toEqual(before);
  });

  it('版が 3 より大きいデータベースでは例外になり、中身に触れない', async () => {
    const db = await v2Database();
    await db.exec('PRAGMA user_version = 4');
    const before = await dump(db);
    await expect(initSchema(db)).rejects.toThrow('newer');
    expect(await dump(db)).toEqual(before);
    expect(await version(db)).toBe(4);
  });

  it('版が負のデータベースでは例外になる', async () => {
    const db = createRawTestDb();
    await db.exec('PRAGMA user_version = -1');
    await expect(initSchema(db)).rejects.toThrow('not supported');
    expect(await db.all(`SELECT name FROM sqlite_master`)).toEqual([]);
  });

  it('版 2 で表がそろっていなければ、例外になり版を上げない', async () => {
    const partial = await v2Database();
    await partial.exec('DROP TABLE timer_session');
    await expect(initSchema(partial)).rejects.toThrow('2 of 3 tables');
    expect(await version(partial)).toBe(2);
  });

  it('版 1 で表がそろっていなければ、作り直さずに例外になる', async () => {
    const empty = createRawTestDb();
    await empty.exec('PRAGMA user_version = 1');
    await expect(initSchema(empty)).rejects.toThrow('0 of 3 tables');
    expect(await empty.all(`SELECT name FROM sqlite_master`)).toEqual([]);

    const partial = await v1Database();
    await partial.exec('DROP TABLE timer_session');
    await expect(initSchema(partial)).rejects.toThrow('2 of 3 tables');
    expect(await version(partial)).toBe(1);
  });

  it('版 0 で表の一部だけがあれば例外になる', async () => {
    const db = createRawTestDb();
    await db.exec('CREATE TABLE beans (id INTEGER PRIMARY KEY)');
    await expect(initSchema(db)).rejects.toThrow('tables');
    expect(await version(db)).toBe(0);
  });
});

describe('版 0 → 版 3 の移行', () => {
  it('抽出の数・開始時刻・総抽出時間・条件・メモ・味わいを保ち、ラップを投目に、ゲストを空にする', async () => {
    const db = await v0Database();
    const before = await db.all<Record<string, unknown>>('SELECT id, bean_id, started_at, duration_sec, bean_weight, water_weight, grind, water_temp, notes, taste_strength, taste_bias FROM brews ORDER BY id');
    const beansBefore = await db.all('SELECT * FROM beans ORDER BY id');
    await initSchema(db);
    expect(await version(db)).toBe(3);
    // beans は作り直さないので空白だけが版 0 の定義のまま。brews の表と索引は新規の版 3 と同じ
    const [migrated, fresh] = [await schemaOf(db), await freshSchema()];
    expect(migrated.filter((row) => row.tbl_name === 'brews')).toEqual(fresh.filter((row) => row.tbl_name === 'brews'));
    expect(migrated.map((row) => row.name)).toEqual(fresh.map((row) => row.name));
    expect(await db.all('PRAGMA foreign_key_check')).toEqual([]);
    expect(await db.all('SELECT id, bean_id, started_at, duration_sec, bean_weight, water_weight, grind, water_temp, notes, taste_strength, taste_bias FROM brews ORDER BY id')).toEqual(before);
    expect(await db.all('SELECT * FROM beans ORDER BY id')).toEqual(beansBefore);

    const repo = createRepository(db);
    const brews = await repo.listBrews();
    expect(brews).toHaveLength(3);
    const byId = new Map(brews.map((b) => [b.id, b]));
    expect(byId.get(1)).toMatchObject({
      beanId: 1, startedAt: 1_000, durationSec: 151, beanWeight: 15, waterWeight: 250, grind: 10, waterTemp: 92, notes: '朝の一杯',
      taste: { strength: 1, bias: -1 }, guests: [],
      pours: [{ start: 0, end: null, water: 50 }, { start: 31, end: null, water: 150 }, { start: 62, end: null, water: null }],
    });
    expect(byId.get(2)).toMatchObject({ beanId: 1, grind: null, waterTemp: null, taste: null, guests: [], pours: [] });
    expect(byId.get(3)).toMatchObject({ beanId: 2, beanWeight: 12.5, taste: { strength: 0, bias: 0 }, guests: [], pours: [{ start: 5, end: null, water: null }] });
    for (const brew of brews) expect(Object.keys(brew)).not.toContain('laps');

    expect(await repo.loadTimerSession()).toEqual({
      beanId: 2, startedAt: 9_000, beanWeight: 15, waterWeight: 250, grind: null, waterTemp: 91,
      pours: [{ start: 12, end: null, water: 50 }, { start: 40, end: null, water: null }],
    });
    expect(await foreignKeys(db)).toBe(1);
  });

  it('もう一度初期化しても何も変わらない', async () => {
    const db = await v0Database();
    await initSchema(db);
    const once = await dump(db);
    await initSchema(db);
    expect(await dump(db)).toEqual(once);
  });

  it('移行後に豆を消すと、その豆の抽出は豆なしで残り、計測中の状態も豆なしになる', async () => {
    const db = await v0Database();
    await initSchema(db);
    const repo = createRepository(db);
    await repo.deleteBean(2);
    expect((await repo.getBrew(3))?.beanId).toBeNull();
    expect(await repo.listBrews()).toHaveLength(3);
    expect((await repo.loadTimerSession())?.beanId).toBeNull();
  });

  it('移行後も新しい抽出を作れ、番号が重ならない', async () => {
    const db = await v0Database();
    await initSchema(db);
    const repo = createRepository(db);
    const created = await repo.createBrew({ beanId: null, startedAt: 10_000, durationSec: 5, beanWeight: null, waterWeight: null, grind: null, waterTemp: null, pours: [{ start: 0, end: 5, water: null }], notes: '' });
    expect(created.id).toBe(4);
  });

  it('計測中の状態の豆が版 0 で消えていれば、豆なしで移す', async () => {
    const db = await v0Database();
    await db.run('UPDATE timer_session SET data = json_set(data, \'$.beanId\', 99)');
    await initSchema(db);
    expect((await createRepository(db).loadTimerSession())?.beanId).toBeNull();
  });

  it.each([
    ['ラップが JSON でない', `UPDATE brews SET laps = 'x' WHERE id = 2`],
    ['ラップの形が違う', `UPDATE brews SET laps = '[{"number":1}]' WHERE id = 3`],
  ])('途中で失敗したら（%s）例外になり、版 0 のデータが残る', async (_, broken) => {
    const db = await v0Database();
    await db.exec(broken);
    const before = await dump(db);
    await expect(initSchema(db)).rejects.toThrow();
    expect(await dump(db)).toEqual(before);
    expect(await version(db)).toBe(0);
  });
});

describe('版 1 → 版 3 の移行', () => {
  it('すべての豆・抽出・計測中の状態を列ごとに保ち、表と索引を新規の版 3 と同じ形にする', async () => {
    const db = await v1Database();
    const before = await dump(db);
    await initSchema(db);
    const after = await dump(db);
    expect(after.version).toBe(3);
    expect(after.beans).toEqual(before.beans);
    expect(after.brews).toEqual(before.brews);
    expect(after.brews).toHaveLength(4);
    expect(after.session).toEqual(before.session);
    expect(after.sequence).toEqual(before.sequence);
    expect(after.schema).toEqual(await freshSchema());
    expect(await db.all('PRAGMA foreign_key_check')).toEqual([]);
    expect(await db.all<{ name: string }>(`SELECT name FROM sqlite_master WHERE name = 'brews_old'`)).toEqual([]);
    expect(await foreignKeys(db)).toBe(1);

    const repo = createRepository(db);
    expect(await repo.getBrew(1)).toMatchObject({
      beanId: 1, startedAt: 1_000, durationSec: 151, beanWeight: 15, waterWeight: 250, grind: 10, waterTemp: 92, notes: '朝の一杯',
      taste: { strength: 1, bias: -1 }, guests: GUESTS,
      pours: [{ start: 0, end: 10, water: 50 }, { start: 30, end: 155, water: 250 }],
    });
    expect(await repo.getBrew(2)).toMatchObject({ beanId: null, durationSec: 0, beanWeight: null, waterWeight: null, taste: null, guests: [], pours: [] });
    expect(await repo.loadTimerSession()).toMatchObject({ beanId: 1, startedAt: 9_000 });
    expect(await repo.listGuestNames()).toEqual(['ゲストB', 'ゲストA']);
  });

  it('移行後は総抽出時間のない抽出を作れ、消した抽出の番号を使い回さない', async () => {
    const db = await v1Database();
    await initSchema(db);
    const created = await createRepository(db).createBrew({
      beanId: null, startedAt: 10_000, durationSec: null, beanWeight: null, waterWeight: null, grind: null, waterTemp: null, pours: [], notes: '',
    });
    expect(created).toMatchObject({ id: 6, durationSec: null });
  });

  it('移行後に豆を消すと、その豆の抽出は豆なしで残り、計測中の状態も豆なしになる', async () => {
    const db = await v1Database();
    await initSchema(db);
    const repo = createRepository(db);
    await repo.deleteBean(1);
    expect((await repo.getBrew(1))?.beanId).toBeNull();
    expect(await repo.listBrews()).toHaveLength(4);
    expect((await repo.loadTimerSession())?.beanId).toBeNull();
  });

  it('もう一度初期化しても何も変わらない', async () => {
    const db = await v1Database();
    await initSchema(db);
    const once = await dump(db);
    await initSchema(db);
    expect(await dump(db)).toEqual(once);
  });

  it.each([
    ['ない豆を指す抽出がある', 'PRAGMA foreign_keys = OFF; UPDATE brews SET bean_id = 99 WHERE id = 3; PRAGMA foreign_keys = ON;', 'Foreign key'],
    ['表の決まりに合わない抽出がある', `PRAGMA ignore_check_constraints = ON; UPDATE brews SET taste_strength = 5 WHERE id = 4; PRAGMA ignore_check_constraints = OFF;`, 'CHECK'],
  ])('途中で失敗したら（%s）例外になり、版 1 のデータが残る', async (_, broken, message) => {
    const db = await v1Database();
    await db.exec(broken);
    const before = await dump(db);
    await expect(initSchema(db)).rejects.toThrow(message);
    expect(await dump(db)).toEqual(before);
    expect(await version(db)).toBe(1);
    expect(await foreignKeys(db)).toBe(1);
  });
});

describe('版 2 → 版 3 の移行', () => {
  it('表と行を作り直さず、豆・抽出（ゲストの JSON を含む）・計測中の状態・番号の採番をそのまま保ち、版だけを 3 にする', async () => {
    const db = await v2Database();
    const before = await dump(db);
    await initSchema(db);
    const after = await dump(db);
    expect(after).toEqual({ ...before, version: 3 });
    expect(after.brews).toHaveLength(4);
    expect(after.schema).toEqual(await freshSchema());
    expect(await db.all('SELECT guests FROM brews ORDER BY id')).toEqual([
      { guests: JSON.stringify(GUESTS) }, { guests: '[]' }, { guests: JSON.stringify([GUESTS[1]]) }, { guests: '[]' },
    ]);
    expect(await foreignKeys(db)).toBe(1);

    const repo = createRepository(db);
    expect(await repo.getBrew(1)).toMatchObject({ beanId: 1, durationSec: 151, notes: 'メモ 1', taste: { strength: 1, bias: -1 }, guests: GUESTS });
    expect(await repo.getBrew(2)).toMatchObject({ beanId: null, durationSec: null, taste: null, guests: [] });
    expect(await repo.loadTimerSession()).toMatchObject({ beanId: 2, startedAt: 9_000 });
    expect(await repo.listGuestNames()).toEqual(['ゲストB', 'ゲストA']);
  });

  it('移行後は既存のゲストを保ったまま入力を頼む人を足せ、消した抽出の番号を使い回さない', async () => {
    const db = await v2Database();
    await initSchema(db);
    const repo = createRepository(db);
    const share = { id: 'a'.repeat(64), key: 'k', expiresAt: 10_000 };
    expect((await repo.shareGuest(1, 'ゲストC', share)).guests).toEqual([...GUESTS, { name: 'ゲストC', taste: null, share }]);
    const created = await repo.createBrew({ beanId: null, startedAt: 10_000, durationSec: null, beanWeight: null, waterWeight: null, grind: null, waterTemp: null, pours: [], notes: '' });
    expect(created.id).toBe(6);
  });

  it('もう一度初期化しても何も変わらない', async () => {
    const db = await v2Database();
    await initSchema(db);
    const once = await dump(db);
    await initSchema(db);
    expect(await dump(db)).toEqual(once);
  });
});
