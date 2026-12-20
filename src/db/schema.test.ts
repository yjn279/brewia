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

const version = async (db: Db) => (await db.all<{ user_version: number }>('PRAGMA user_version'))[0].user_version;
const dump = async (db: Db) => ({
  version: await version(db),
  schema: await db.all(`SELECT type, name, sql FROM sqlite_master ORDER BY name`),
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

describe('版の管理', () => {
  it('新規のデータベースは版 1 の表で作られる', async () => {
    const db = createRawTestDb();
    await initSchema(db);
    expect(await version(db)).toBe(SCHEMA_VERSION);
    expect(SCHEMA_VERSION).toBe(1);
    const columns = (await db.all<{ name: string; notnull: number }>('PRAGMA table_info(brews)')).map((c) => `${c.name}:${c.notnull}`);
    expect(columns).toEqual(expect.arrayContaining(['bean_id:0', 'bean_weight:0', 'water_weight:0', 'pours:1', 'guests:1']));
    expect(columns.some((c) => c.startsWith('laps:'))).toBe(false);
    expect((await db.all<{ foreign_keys: number }>('PRAGMA foreign_keys'))[0].foreign_keys).toBe(1);
  });

  it('版 1 で初期化しても何も変わらない', async () => {
    const db = createRawTestDb();
    await initSchema(db);
    const repo = createRepository(db);
    const bean = await repo.createBean({ name: '豆', roaster: '店', country: null, region: '', farm: '', variety: '', process: null, roast: null, priceJpy: null, notes: '' });
    await repo.createBrew({ beanId: bean.id, startedAt: 1, durationSec: 10, beanWeight: null, waterWeight: null, grind: null, waterTemp: null, pours: [], notes: '' });
    const before = await dump(db);
    await initSchema(db);
    expect(await dump(db)).toEqual(before);
  });

  it('版が 1 より大きいデータベースでは例外になり、中身に触れない', async () => {
    const db = createRawTestDb();
    await db.exec('PRAGMA user_version = 2');
    await expect(initSchema(db)).rejects.toThrow('newer');
    expect(await version(db)).toBe(2);
    expect(await db.all(`SELECT name FROM sqlite_master`)).toEqual([]);
  });

  it('版 0 で表の一部だけがあれば例外になる', async () => {
    const db = createRawTestDb();
    await db.exec('CREATE TABLE beans (id INTEGER PRIMARY KEY)');
    await expect(initSchema(db)).rejects.toThrow('tables');
    expect(await version(db)).toBe(0);
  });
});

describe('版 0 → 版 1 の移行', () => {
  it('抽出の数・開始時刻・総抽出時間・条件・メモ・味わいを保ち、ラップを投目に、ゲストを空にする', async () => {
    const db = await v0Database();
    const before = await db.all<Record<string, unknown>>('SELECT id, bean_id, started_at, duration_sec, bean_weight, water_weight, grind, water_temp, notes, taste_strength, taste_bias FROM brews ORDER BY id');
    const beansBefore = await db.all('SELECT * FROM beans ORDER BY id');
    await initSchema(db);
    expect(await version(db)).toBe(1);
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
    expect((await db.all<{ foreign_keys: number }>('PRAGMA foreign_keys'))[0].foreign_keys).toBe(1);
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
