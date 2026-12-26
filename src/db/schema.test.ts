import type { Db } from './db';
import { createRepository } from './repository';
import { initSchema, SCHEMA_VERSION } from './schema';
import { createRawTestDb, createTestSettings } from './testing';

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

// 版 4（ba11a1f の src/db/schema.ts）の表の定義。
const V4_SCHEMA = `
  ${V1_SCHEMA.slice(V1_SCHEMA.indexOf('CREATE TABLE beans'), V1_SCHEMA.indexOf('CREATE TABLE brews'))}
  CREATE TABLE brews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bean_id INTEGER REFERENCES beans(id) ON DELETE SET NULL,
    started_at INTEGER NOT NULL,
    duration_sec INTEGER CHECK (duration_sec IS NULL OR duration_sec >= 0),
    bean_weight REAL CHECK (bean_weight IS NULL OR bean_weight > 0),
    water_weight REAL CHECK (water_weight IS NULL OR water_weight > 0),
    grind REAL,
    water_temp REAL,
    pours TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    invite TEXT
  );
  CREATE INDEX brews_bean_id ON brews(bean_id);
  CREATE INDEX brews_started_at ON brews(started_at);
  CREATE TABLE people (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE CHECK (length(name) > 0 OR id = 1),
    created_at INTEGER NOT NULL
  );
  CREATE TABLE tastes (
    brew_id INTEGER NOT NULL REFERENCES brews(id) ON DELETE CASCADE,
    person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    strength INTEGER NOT NULL CHECK (strength BETWEEN -1 AND 1),
    bias INTEGER NOT NULL CHECK (bias BETWEEN -1 AND 1),
    notes TEXT NOT NULL DEFAULT '',
    answer_id TEXT,
    PRIMARY KEY (brew_id, person_id),
    UNIQUE (brew_id, answer_id)
  );
  CREATE INDEX tastes_person_id ON tastes(person_id);
  ${V1_SCHEMA.slice(V1_SCHEMA.indexOf('CREATE TABLE timer_session'))}
`;

// 版 5（970ebb6 の src/db/schema.ts）の表の定義。beans・people・timer_session は版 4 と同じ。
const V5_SCHEMA = `
  ${V4_SCHEMA.slice(V4_SCHEMA.indexOf('CREATE TABLE beans'), V4_SCHEMA.indexOf('CREATE TABLE brews'))}
  ${V4_SCHEMA.slice(V4_SCHEMA.indexOf('CREATE TABLE brews'), V4_SCHEMA.indexOf('CREATE TABLE people')).replace(`DEFAULT '',\n    invite TEXT`, `DEFAULT ''`)}
  ${V4_SCHEMA.slice(V4_SCHEMA.indexOf('CREATE TABLE people'), V4_SCHEMA.indexOf('CREATE TABLE tastes'))}
  CREATE TABLE tastes (
    brew_id INTEGER NOT NULL REFERENCES brews(id) ON DELETE CASCADE,
    person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    strength INTEGER NOT NULL CHECK (strength BETWEEN -1 AND 1),
    bias INTEGER NOT NULL CHECK (bias BETWEEN -1 AND 1),
    notes TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (brew_id, person_id)
  );
  CREATE INDEX tastes_person_id ON tastes(person_id);
  CREATE TABLE invites (
    id TEXT PRIMARY KEY NOT NULL,
    brew_id INTEGER NOT NULL REFERENCES brews(id) ON DELETE CASCADE,
    person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE CHECK (person_id <> 1),
    url TEXT NOT NULL,
    key TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    received_at INTEGER NOT NULL,
    UNIQUE (brew_id, person_id)
  );
  CREATE INDEX invites_person_id ON invites(person_id);
  ${V4_SCHEMA.slice(V4_SCHEMA.indexOf('CREATE TABLE timer_session'))}
`;

// 版 6（396e20d の src/db/schema.ts）で版 5 に足した表の定義。
const V6_PRESETS = `
  CREATE TABLE presets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE CHECK (length(name) > 0),
    bean_weight REAL CHECK (bean_weight IS NULL OR bean_weight > 0),
    water_weight REAL CHECK (water_weight IS NULL OR water_weight > 0),
    grind REAL,
    water_temp REAL,
    pours TEXT NOT NULL,
    selected INTEGER NOT NULL DEFAULT 0 CHECK (selected IN (0, 1)),
    created_at INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX presets_selected ON presets(selected) WHERE selected = 1;
`;

// 版 7（88bad40 の src/db/schema.ts）で版 6 に足した、同期の控えとトリガーの定義。
const V7_NOW = `CAST(unixepoch('subsec') * 1000 AS INTEGER)`;
const V7_EDITED = `edited_at = MAX(edited_at + 1, ${V7_NOW}), sent = 0`;
const v7TasteUid = (row: string) => `(
      (SELECT uid FROM sync_records WHERE kind = 'brews' AND row_id = ${row}.brew_id) || '.' ||
      (SELECT uid FROM sync_records WHERE kind = 'people' AND row_id = ${row}.person_id)
    )`;
const v7Triggers = (kind: string, before: string, after = before.replaceAll('OLD.', 'NEW.')) => `
  CREATE TRIGGER ${kind}_added AFTER INSERT ON ${kind} BEGIN
    INSERT INTO sync_records (kind, row_id) VALUES ('${kind}', NEW.id);
  END;
  CREATE TRIGGER ${kind}_edited AFTER UPDATE ON ${kind} WHEN (${before}) IS NOT (${after}) BEGIN
    UPDATE sync_records SET ${V7_EDITED} WHERE kind = '${kind}' AND row_id = NEW.id;
  END;
  CREATE TRIGGER ${kind}_deleted AFTER DELETE ON ${kind} BEGIN
    UPDATE sync_records SET ${V7_EDITED}, deleted = 1 WHERE kind = '${kind}' AND row_id = OLD.id;
  END;
`;
const V7_SYNC = `
  CREATE TABLE sync_records (
    uid TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
    kind TEXT NOT NULL,
    row_id INTEGER,
    edited_at INTEGER NOT NULL DEFAULT (${V7_NOW}),
    sent INTEGER NOT NULL DEFAULT 0 CHECK (sent IN (0, 1)),
    on_server INTEGER NOT NULL DEFAULT 0 CHECK (on_server IN (0, 1)),
    deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1))
  );
  CREATE UNIQUE INDEX sync_records_row ON sync_records(kind, row_id);
  CREATE TABLE sync_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    cursor INTEGER,
    provider TEXT,
    synced_at INTEGER
  );
  INSERT INTO sync_state (id) VALUES (1);
  INSERT INTO sync_records (uid, kind, row_id, edited_at) SELECT printf('%02x%016x%014x', 1, created_at, id), 'people', id, created_at FROM people;
  INSERT INTO sync_records (uid, kind, row_id, edited_at) SELECT printf('%02x%016x%014x', 2, created_at, id), 'beans', id, updated_at FROM beans;
  INSERT INTO sync_records (uid, kind, row_id, edited_at) SELECT printf('%02x%016x%014x', 3, created_at, id), 'presets', id, created_at FROM presets;
  INSERT INTO sync_records (uid, kind, row_id, edited_at) SELECT printf('%02x%016x%014x', 4, started_at, id), 'brews', id, started_at FROM brews;
  UPDATE sync_records SET uid = 'self' WHERE kind = 'people' AND row_id = 1;
  INSERT INTO sync_records (uid, kind, edited_at) SELECT ${v7TasteUid('tastes')}, 'tastes', started_at FROM tastes JOIN brews ON brews.id = brew_id;
  ${v7Triggers('people', 'OLD.name, OLD.created_at')}
  ${v7Triggers('beans', 'OLD.name, OLD.roaster, OLD.country, OLD.region, OLD.farm, OLD.variety, OLD.process, OLD.roast, OLD.price_jpy, OLD.notes, OLD.created_at, OLD.updated_at')}
  ${v7Triggers('presets', 'OLD.name, OLD.bean_weight, OLD.water_weight, OLD.grind, OLD.water_temp, OLD.pours, OLD.created_at')}
  ${v7Triggers('brews', '(SELECT id FROM beans WHERE id = OLD.bean_id), OLD.started_at, OLD.duration_sec, OLD.bean_weight, OLD.water_weight, OLD.grind, OLD.water_temp, OLD.pours, OLD.notes',
    'NEW.bean_id, NEW.started_at, NEW.duration_sec, NEW.bean_weight, NEW.water_weight, NEW.grind, NEW.water_temp, NEW.pours, NEW.notes')}
  CREATE TRIGGER tastes_added AFTER INSERT ON tastes BEGIN
    INSERT INTO sync_records (uid, kind) VALUES (${v7TasteUid('NEW')}, 'tastes') ON CONFLICT (uid) DO UPDATE SET ${V7_EDITED}, deleted = 0;
  END;
  CREATE TRIGGER tastes_edited AFTER UPDATE ON tastes WHEN (OLD.strength, OLD.bias, OLD.notes) IS NOT (NEW.strength, NEW.bias, NEW.notes) BEGIN
    UPDATE sync_records SET ${V7_EDITED} WHERE uid = ${v7TasteUid('NEW')};
  END;
  CREATE TRIGGER tastes_deleted AFTER DELETE ON tastes BEGIN
    UPDATE sync_records SET ${V7_EDITED}, deleted = 1 WHERE uid = ${v7TasteUid('OLD')};
  END;
`;

const init = (db: Db, selfName: string | null = null) => initSchema(db, createTestSettings(selfName));
const version = async (db: Db) => (await db.all<{ user_version: number }>('PRAGMA user_version'))[0].user_version;
const foreignKeys = async (db: Db) => (await db.all<{ foreign_keys: number }>('PRAGMA foreign_keys'))[0].foreign_keys;
const schemaOf = (db: Db) => db.all<{ type: string; name: string; tbl_name: string; sql: string | null }>(`SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY name`);
const freshSchema = async () => {
  const db = createRawTestDb();
  await init(db);
  return schemaOf(db);
};
/** すべての表の中身と、版、番号の採番、表の定義。同期の控えは、番号が毎回変わるので、sync に分ける。 */
const dump = async (db: Db) => {
  const schema = await schemaOf(db);
  const tables = schema.filter(({ type, name }) => type === 'table' && !name.startsWith('sync_')).map(({ name }) => name);
  return {
    version: await version(db), schema,
    rows: Object.fromEntries(await Promise.all(tables.map(async (name) => [name, await db.all(`SELECT * FROM ${name} ORDER BY rowid`)]))) as Record<string, Record<string, unknown>[]>,
  };
};
/** 1 文ずつ流し、fails が true を返した文を例外にする。 */
function failing(db: Db, fails: (sql: string) => boolean): Db {
  const check = (sql: string) => { if (fails(sql)) throw new Error('失敗させた文'); };
  return {
    exec: async (sql) => {
      // トリガーの中の文は分けない
      for (const statement of sql.split(/;(?!\s*END\b)/).map((part) => part.trim()).filter(Boolean)) {
        // 巻き戻しは、文の失敗のあとに必ず呼ばれるので数えない
        if (statement !== 'ROLLBACK') check(statement);
        await db.exec(statement);
      }
    },
    run: async (sql, params) => { check(sql); return db.run(sql, params); },
    all: async (sql, params) => { check(sql); return db.all(sql, params); },
  };
}
const KEPT = 'id, bean_id, started_at, duration_sec, bean_weight, water_weight, grind, water_temp, notes';
const kept = (db: Db) => db.all(`SELECT ${KEPT} FROM brews ORDER BY id`);
const peopleOf = (db: Db) => db.all<{ id: number; name: string; created_at: number }>('SELECT * FROM people ORDER BY id');
/** 抽出ごとの、名前と味わい（と、あればメモ）。 */
async function tastesOf(db: Db) {
  const rows = await db.all<{ brew_id: number; name: string; strength: number; bias: number; notes: string }>(
    'SELECT tastes.*, name FROM tastes JOIN people ON people.id = person_id ORDER BY brew_id, tastes.rowid',
  );
  return rows.map(({ brew_id, name, strength, bias, notes }) => [brew_id, name, strength, bias, ...(notes === '' ? [] : [notes])]);
}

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

/** 版 3 のデータベース: 版 2 と同じ表で、ゲストが届いたメモと、入力を頼んだ受け渡し口を持つ。 */
async function v3Database(): Promise<Db> {
  const db = await v2Database();
  const share = { id: 'a'.repeat(64), key: 'k', expiresAt: 10_000 };
  await db.run('UPDATE brews SET guests = ? WHERE id = 1', [JSON.stringify([
    { name: 'ゲストA', taste: { strength: -1, bias: 1 }, notes: '香りがいい\n2 行目' }, { name: '待っている人', taste: null, share }, { name: 'ゲストB', taste: null, share },
  ])]);
  await db.exec('PRAGMA user_version = 3');
  return db;
}

/** 版 4 のデータベース: 豆 2・人 4（番号 3 は消した後）・抽出 4（番号 5 は消した後）。味わいは抽出の順に並ばず、招待で届いたメモと番号、期限内と期限切れの招待、計測中の状態がある。 */
async function v4Database(): Promise<Db> {
  const db = createRawTestDb();
  await db.exec(V4_SCHEMA);
  await db.exec('PRAGMA foreign_keys = ON');
  await db.run(`INSERT INTO beans (id, name, roaster, country, region, farm, variety, process, roast, price_jpy, notes, created_at, updated_at)
    VALUES (1, 'ケニア', '焙煎所 A', 'kenya', 'ニエリ', '農園', 'SL28', 'washed', 'light', 1800, '', 100, 150), (2, 'ブラジル', ' ', NULL, '', '', '', NULL, NULL, NULL, 'メモ', 200, 200)`);
  await db.run(`INSERT INTO people (id, name, created_at) VALUES (1, 'ゆう', 50), (2, 'ゆい', 1000), (3, '消した人', 1500), (4, 'はるか', 2000), (5, 'まだ飲んでいない人', 2500)`);
  await db.run('DELETE FROM people WHERE id = 3');
  const invite = (expiresAt: number, receivedAt: number) => JSON.stringify({ id: 'a'.repeat(64), url: `https://example.com/i#${'T'.repeat(43)}`, key: 'key', expiresAt, receivedAt });
  const brew = (id: number, beanId: number | null, duration: number | null, sent: string | null) =>
    db.run(`INSERT INTO brews (id, bean_id, started_at, duration_sec, bean_weight, water_weight, grind, water_temp, pours, notes, invite)
      VALUES (?, ?, ?, ?, 15, 250, NULL, 92.5, ?, ?, ?)`, [id, beanId, id * 1_000, duration, JSON.stringify([{ start: 0, end: 10, water: 50 }]), `メモ ${id}`, sent]);
  await brew(1, 1, 151, invite(4_000_000_000_000, 700));
  await brew(2, null, null, invite(4_000_000_000_000, 0));
  await brew(3, 2, 0, invite(5_000, 600));
  await brew(4, 1, 200, null);
  await brew(5, 1, 100, null);
  await db.run('DELETE FROM brews WHERE id = 5');
  await db.run(`INSERT INTO tastes (brew_id, person_id, strength, bias, notes, answer_id) VALUES
    (3, 4, 0, 0, '香りがいい' || char(10) || '2 行目', '${'b'.repeat(64)}'), (1, 4, -1, 1, '', '${'c'.repeat(64)}'), (1, 1, 1, -1, '', NULL),
    (3, 1, 0, 1, '', NULL), (1, 2, 0, 0, '手で直した', '${'b'.repeat(64)}')`);
  await db.run('INSERT INTO timer_session (id, data) VALUES (1, ?)', [JSON.stringify({
    beanId: 2, startedAt: 9_000, beanWeight: 15, waterWeight: 250, grind: null, waterTemp: 91, pours: [{ start: 0, end: 10, water: 50 }],
  })]);
  await db.exec('PRAGMA user_version = 4');
  return db;
}

/** 版 5 のデータベース: 版 4 と同じ中身を版 5 の形で持ち、招待は抽出と人の組ごとに 3 つ（期限内、取り込み済み、期限切れ）。 */
async function v5Database(): Promise<Db> {
  const from = await v4Database();
  const db = createRawTestDb();
  await db.exec(V5_SCHEMA);
  await db.exec('PRAGMA foreign_keys = ON');
  for (const table of ['beans', 'people', 'brews', 'tastes', 'timer_session', 'sqlite_sequence']) {
    if (table === 'sqlite_sequence') await db.exec('DELETE FROM sqlite_sequence');
    for (const { invite: _, answer_id: __, ...row } of await from.all<Record<string, string | number | null>>(`SELECT * FROM ${table} ORDER BY rowid`)) {
      await db.run(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`, Object.values(row));
    }
  }
  const url = `https://example.com/i#${'T'.repeat(43)}`;
  await db.run(`INSERT INTO invites (id, brew_id, person_id, url, key, expires_at, received_at) VALUES
    ('${'f'.repeat(64)}', 3, 4, ?, 'k1', 5000, 600), ('${'a'.repeat(64)}', 1, 4, ?, 'k2', 4000000000000, 700), ('${'e'.repeat(64)}', 2, 5, ?, 'k3', 4000000000000, 0)`, [url, url, url]);
  await db.exec('PRAGMA user_version = 5');
  return db;
}

/** 版 6 のデータベース: 版 5 と同じ中身に、プリセット 2（番号 2 は消した後、3 を選んでいる）と、プリセットを選んで始めた計測中の状態を足す。 */
async function v6Database(): Promise<Db> {
  const db = await v5Database();
  await db.exec(V6_PRESETS);
  await db.run(`INSERT INTO presets (id, name, bean_weight, water_weight, grind, water_temp, pours, selected, created_at) VALUES
    (1, 'いつもの', 15, 250, 18.5, NULL, '[{"start":0,"end":15,"water":60}]', 0, 300), (2, '消したもの', NULL, NULL, NULL, NULL, '[]', 0, 400), (3, '濃いめ', NULL, 200, NULL, 92, '[]', 1, 500)`);
  await db.run('DELETE FROM presets WHERE id = 2');
  await db.run(`UPDATE timer_session SET data = json_set(data, '$.preset', json('{"name":"濃いめ","pours":[]}'))`);
  await db.exec('PRAGMA user_version = 6');
  return db;
}

/** 版 7 のデータベース: 版 6 と同じ中身で、ログインして、すべてを送り終えている。 */
async function v7Database(): Promise<Db> {
  const db = await v6Database();
  await db.exec(V7_SYNC);
  await db.exec(`UPDATE sync_records SET sent = 1, on_server = 1; UPDATE sync_state SET cursor = 42, provider = 'google', synced_at = 600; PRAGMA user_version = 7`);
  return db;
}
const olds: [number, () => Promise<Db>][] = [[0, v0Database], [1, v1Database], [2, v2Database], [3, v3Database], [4, v4Database], [5, v5Database], [6, v6Database], [7, v7Database]];
const guestOlds = olds.filter(([from]) => from < 4);

describe('版の管理', () => {
  it('新規のデータベースは版 8 の表で作られ、名前のない自分が 1 人いて、プリセットはない', async () => {
    const db = createRawTestDb();
    await init(db);
    expect(await version(db)).toBe(SCHEMA_VERSION);
    expect(SCHEMA_VERSION).toBe(8);
    const columns = (await db.all<{ name: string }>('PRAGMA table_info(brews)')).map(({ name }) => name);
    expect(columns).toEqual(['id', 'bean_id', 'started_at', 'duration_sec', 'bean_weight', 'water_weight', 'grind', 'water_temp', 'pours', 'notes']);
    expect(await peopleOf(db)).toEqual([{ id: 1, name: '', created_at: expect.any(Number) }]);
    expect(await db.all('SELECT * FROM presets')).toEqual([]);
    expect(await db.all('SELECT uid, kind, row_id, sent, on_server, deleted FROM sync_records')).toEqual([{ uid: 'self', kind: 'people', row_id: 1, sent: 0, on_server: 0, deleted: 0 }]);
    expect(await db.all('SELECT * FROM sync_state')).toEqual([{ id: 1, cursor: null, provider: null, synced_at: null }]);
    expect(await foreignKeys(db)).toBe(1);
  });

  it('総抽出時間は null か 0 以上で、負の値は表が受け付けない', async () => {
    const db = createRawTestDb();
    await init(db);
    const insert = (duration: number | null) => db.run(`INSERT INTO brews (started_at, duration_sec, pours) VALUES (1, ?, '[]')`, [duration]);
    await insert(null);
    await insert(0);
    await expect(insert(-1)).rejects.toThrow('CHECK');
    expect(await db.all('SELECT duration_sec FROM brews ORDER BY id')).toEqual([{ duration_sec: null }, { duration_sec: 0 }]);
  });

  it('選んでいるプリセットは 1 つまでで、2 つ目は表が受け付けない', async () => {
    const db = createRawTestDb();
    await init(db);
    const insert = (name: string, selected: number) => db.run(`INSERT INTO presets (name, pours, selected, created_at) VALUES (?, '[]', ?, 1)`, [name, selected]);
    for (const [name, selected] of [['A', 0], ['B', 0], ['C', 1]] as const) await insert(name, selected);
    await expect(insert('D', 1)).rejects.toThrow('UNIQUE');
    await expect(insert('E', 2)).rejects.toThrow('CHECK');
    await expect(db.run(`UPDATE presets SET selected = 1 WHERE name = 'A'`)).rejects.toThrow('UNIQUE');
  });

  it('版 8 で初期化しても、何も変わらず、データベースの外にも触れない', async () => {
    const db = await v3Database();
    await init(db, 'ゆう');
    const before = await dump(db);
    const settings = createTestSettings('別の名前');
    await initSchema(db, settings);
    expect(await dump(db)).toEqual(before);
    expect(settings.items.size).toBe(1);
  });

  it('版が 8 より大きいデータベースでは例外になり、中身に触れない', async () => {
    const db = await v2Database();
    await db.exec('PRAGMA user_version = 9');
    const before = await dump(db);
    await expect(init(db)).rejects.toThrow('newer');
    expect(await dump(db)).toEqual(before);
  });

  it('版が負のデータベースでは例外になる', async () => {
    const db = createRawTestDb();
    await db.exec('PRAGMA user_version = -1');
    await expect(init(db)).rejects.toThrow('not supported');
    expect(await db.all(`SELECT name FROM sqlite_master`)).toEqual([]);
  });

  it.each(olds)('版 %s で表がそろっていなければ、作り直さずに例外になる', async (from, database) => {
    const partial = await database();
    await partial.exec('DROP TABLE timer_session');
    const count = [3, 3, 3, 3, 5, 6, 7, 9][from];
    await expect(init(partial)).rejects.toThrow(`${count - 1} of ${count} tables`);
    expect(await version(partial)).toBe(from);
    if (from === 0) return;
    const empty = createRawTestDb();
    await empty.exec(`PRAGMA user_version = ${from}`);
    await expect(init(empty)).rejects.toThrow(`0 of ${count} tables`);
    expect(await empty.all(`SELECT name FROM sqlite_master`)).toEqual([]);
  });
});

describe.each(olds)('版 %s → 版 8 の移行', (from, database) => {
  it('豆・抽出・プリセット・計測中の状態・番号の採番を保ち、表と索引とトリガーを新規の版 8 と同じ形にする', async () => {
    const db = await database();
    const [before, brews] = [await dump(db), await kept(db)];
    await init(db);
    const after = await dump(db);
    expect(after.version).toBe(8);
    expect(after.rows.beans).toEqual(before.rows.beans);
    expect(await kept(db)).toEqual(brews);
    expect(after.rows.sqlite_sequence).toEqual(expect.arrayContaining(before.rows.sqlite_sequence));
    // 版 0 の beans と timer_session は作り直さず、版 6 からの presets は列を足すので、定義の空白だけが違う
    const shape = (schema: typeof after.schema) => schema.map((row) => ({ ...row, sql: row.sql?.replace('IF NOT EXISTS ', '').replace(/\s*([,)]|$)/g, '$1').replace(/\s+/g, ' ') }));
    expect(shape(after.schema)).toEqual(shape(await freshSchema()));
    if (from > 0) {
      const [session] = before.rows.timer_session;
      const { preset = null, ...data } = JSON.parse(session.data as string);
      expect(after.rows.timer_session.map((row) => ({ ...row, data: JSON.parse(row.data as string) }))).toEqual([{ ...session, data: { ...data, preset: preset && { ...preset, country: null } } }]);
      expect(after.rows.brews.map((row) => row.pours)).toEqual(before.rows.brews.map((row) => row.pours));
    }
    expect(after.rows.presets).toEqual((before.rows.presets ?? []).map((preset) => ({ ...preset, country: null })));
    expect(after.rows.invites).toEqual(before.rows.invites ?? []);
    expect(await db.all('PRAGMA foreign_key_check')).toEqual([]);
    expect(await foreignKeys(db)).toBe(1);
  });

  it('どの 1 文で失敗しても例外になり、元のデータと外の自分の名前が残って、次の起動で移せる', async () => {
    const complete = await database();
    const statements: string[] = [];
    await init(failing(complete, (sql) => { statements.push(sql); return false; }), 'ゆう');
    const first = statements.indexOf('BEGIN');
    const last = statements.indexOf('COMMIT');
    expect(last - first).toBeGreaterThan(from < 7 ? 20 : 8);
    const db = await database();
    const before = await dump(db);
    const settings = createTestSettings('ゆう');
    for (let failed = first; failed <= last; failed += 1) {
      let count = -1;
      await expect(initSchema(failing(db, () => { count += 1; return count === failed; }), settings)).rejects.toThrow('失敗させた文');
      expect(await dump(db)).toEqual(before);
      expect(await foreignKeys(db)).toBe(1);
    }
    expect(settings.items.size).toBe(1);
    await initSchema(db, settings);
    const { people, ...rows } = (await dump(db)).rows;
    const { people: expected, ...others } = (await dump(complete)).rows;
    expect(rows).toEqual(others);
    expect(people.map(({ id, name }) => [id, name])).toEqual(expected.map(({ id, name }) => [id, name]));
  });

  it('もう一度初期化しても何も変わらない', async () => {
    const db = await database();
    await init(db);
    const once = await dump(db);
    await init(db);
    expect(await dump(db)).toEqual(once);
  });

  it('すべての記録に重ならない番号が付き、版 7 で送り終えたもののほかは、まだ送っていない', async () => {
    const db = await database();
    await init(db);
    const records = await db.all<{ uid: string; kind: string; row_id: number | null }>('SELECT uid, kind, row_id FROM sync_records WHERE sent = ? AND on_server = ? AND deleted = 0', from < 7 ? [0, 0] : [1, 1]);
    const uids = new Map(records.map(({ uid, kind, row_id }) => [`${kind} ${row_id}`, uid]));
    for (const kind of ['people', 'beans', 'presets', 'brews']) {
      const rows = await db.all<{ id: number }>(`SELECT id FROM ${kind}`);
      expect(records.filter((record) => record.kind === kind)).toHaveLength(rows.length);
      for (const { id } of rows) expect(uids.get(`${kind} ${id}`)).toMatch(kind === 'people' && id === 1 ? /^self$/ : /^[0-9a-f]{32}$/);
    }
    const tastes = await db.all<{ brew_id: number; person_id: number }>('SELECT brew_id, person_id FROM tastes');
    expect(records.filter(({ kind }) => kind === 'tastes').map(({ uid }) => uid).sort()).toEqual(tastes.map(({ brew_id, person_id }) => `${uids.get(`brews ${brew_id}`)}.${uids.get(`people ${person_id}`)}`).sort());
  });

  it('同じデータを別々に移しても、番号と直した時刻が同じになる', async () => {
    const records = await Promise.all([0, 1].map(async () => {
      const db = await database();
      await init(db, 'ゆう');
      // 版 3 までは、自分を移行のときに作る
      return db.all(`SELECT * FROM sync_records WHERE uid <> 'self' ORDER BY uid`);
    }));
    expect(records[0].length).toBeGreaterThan(3);
    expect(records[1]).toEqual(records[0]);
  });

  it('移行後に作る抽出の番号は、消した抽出の番号とも重ならない', async () => {
    const db = await database();
    await init(db);
    const created = await createRepository(db).createBrew({
      beanId: null, startedAt: 10_000, durationSec: null, beanWeight: null, waterWeight: null, grind: null, waterTemp: null, pours: [], notes: '',
    });
    expect(created.id).toBe(from === 0 ? 4 : 6);
  });

  it('移行後に豆を消すと、その豆の抽出は味わいごと豆なしで残る', async () => {
    const db = await database();
    await init(db);
    const repo = createRepository(db);
    const before = await repo.getBrew(1);
    const count = (await repo.listBrews()).length;
    await repo.deleteBean(1);
    expect(await repo.getBrew(1)).toEqual({ ...before, beanId: null });
    expect(await repo.listBrews()).toHaveLength(count);
  });

  it.each([
    ['ない豆を指す抽出がある', 'PRAGMA foreign_keys = OFF; UPDATE brews SET bean_id = 99 WHERE id = 3; PRAGMA foreign_keys = ON;', 'Foreign key'],
    ['計測中の状態が JSON でない', `UPDATE timer_session SET data = 'x'`, 'JSON'],
    ...(from >= 5 ? [] : [
      ['決まりに合わない味わいがある', `PRAGMA ignore_check_constraints = ON; UPDATE ${from === 4 ? 'tastes SET strength = 5 WHERE brew_id = 1' : 'brews SET taste_strength = 5, taste_bias = 0 WHERE id = 2'}; PRAGMA ignore_check_constraints = OFF;`, 'CHECK'],
    ]),
  ])('途中で失敗したら（%s）例外になり、元のデータと外の自分の名前が残る', async (_, broken, message) => {
    const db = await database();
    await db.exec(broken);
    const before = await dump(db);
    const settings = createTestSettings('ゆう');
    await expect(initSchema(db, settings)).rejects.toThrow(message);
    expect(await dump(db)).toEqual(before);
    expect(await version(db)).toBe(from);
    expect(await foreignKeys(db)).toBe(1);
    expect([...settings.items.values()]).toEqual(['ゆう']);
  });
});

describe.each(guestOlds)('版 %s の自分の名前の移行', (_, database) => {
  it('自分の名前があれば自分の行に移して外からは消し、なければ空のまま', async () => {
    const [named, unnamed] = [createTestSettings(' ゆう '), createTestSettings()];
    const db = await database();
    await initSchema(db, named);
    expect((await peopleOf(db))[0]).toMatchObject({ id: 1, name: 'ゆう' });
    expect(named.items.size).toBe(0);
    const other = await database();
    await initSchema(other, unnamed);
    expect((await peopleOf(other))[0]).toMatchObject({ id: 1, name: '' });
  });
});

describe('版 4 の人と味わいの移行', () => {
  it('人・味わい・メモを、並びと番号の採番ごとそのまま残し、招待は終わらせる', async () => {
    const db = await v4Database();
    const before = (await dump(db)).rows;
    await init(db);
    const after = (await dump(db)).rows;
    expect(after.people).toEqual(before.people);
    expect(after.tastes).toEqual(before.tastes.map(({ answer_id: _, ...taste }) => taste));
    expect(after.sqlite_sequence).toHaveLength(before.sqlite_sequence.length);
    const repo = createRepository(db);
    expect(await repo.getBrew(1)).toEqual({
      id: 1, beanId: 1, startedAt: 1_000, durationSec: 151, beanWeight: 15, waterWeight: 250, grind: null, waterTemp: 92.5, pours: [{ start: 0, end: 10, water: 50 }], notes: 'メモ 1',
      tastes: [
        { personId: 4, taste: { strength: -1, bias: 1 }, notes: '' }, { personId: 1, taste: { strength: 1, bias: -1 }, notes: '' }, { personId: 2, taste: { strength: 0, bias: 0 }, notes: '手で直した' },
      ],
      invites: [],
    });
    expect((await repo.listBrews()).map(({ id, tastes, invites }) => [id, tastes.length, invites.length])).toEqual([[4, 0, 0], [3, 2, 0], [2, 0, 0], [1, 3, 0]]);
    expect((await repo.createPerson('新しい人')).id).toBe(6);
  });

  it('外に自分の名前と使わない印が残っていても、版 4 の名前を保ち、外からは消す', async () => {
    const db = await v4Database();
    const settings = createTestSettings('前の名前');
    settings.items.set('guideDone', 'true');
    await initSchema(db, settings);
    expect((await peopleOf(db))[0]).toEqual({ id: 1, name: 'ゆう', created_at: 50 });
    expect(settings.items.size).toBe(0);
  });
});

describe('版 5 の記録の移行', () => {
  it('豆・抽出・人・味わい・メモ・招待と番号の採番を、1 つも変えずに残す', async () => {
    const db = await v5Database();
    const { timer_session: _, ...before } = (await dump(db)).rows;
    await init(db, '前の名前');
    const { timer_session: __, presets, ...after } = (await dump(db)).rows;
    expect(after).toEqual(before);
    expect([before.beans, before.brews, before.people, before.tastes, before.invites].map((rows) => rows.length)).toEqual([2, 4, 4, 5, 3]);
    expect(presets).toEqual([]);
    const repo = createRepository(db);
    expect((await repo.getBrew(1))?.invites).toEqual([{ personId: 4, id: 'a'.repeat(64), url: `https://example.com/i#${'T'.repeat(43)}`, key: 'k2', expiresAt: 4_000_000_000_000, receivedAt: 700 }]);
    expect((await repo.createPerson('新しい人')).id).toBe(6);
  });
});

describe.each([[6, v6Database], [7, v7Database]])('版 %s のプリセットの生産国', (_, database) => {
  it('名前が同じ豆の生産国を入れる。後ろの番号は、同じ名前の豆がなければ除いて比べ、1 つに決まらなければ null のまま', async () => {
    const db = await database();
    const beans: [string, string | null][] = [
      ['ゲイシャ', 'panama'], ['ブレンド 3', 'blended'], ['ブレンド', 'brazil'], ['モカ', 'yemen'], ['モカ', 'ethiopia'], ['キリマンジャロ', 'tanzania'], ['キリマンジャロ', 'tanzania'], ['キリマンジャロ', null], ['マンデリン 2', null], ['マンデリン', 'indonesia'],
    ];
    for (const [name, country] of beans) await db.run(`INSERT INTO beans (name, roaster, country, created_at, updated_at) VALUES (?, ' ', ?, 1, 1)`, [name, country]);
    const expected = {
      'ケニア': 'kenya', 'ケニア 2': 'kenya', 'ケニア 2 3': null, 'ケニア2': null, 'ケニア 深煎り': null, 'ブラジル': null, 'ゲイシャ 12': 'panama',
      'ブレンド 3': 'blended', 'ブレンド 4': 'brazil', 'モカ': null, 'キリマンジャロ': 'tanzania', 'マンデリン 2': null, 'マンデリン 3': 'indonesia', '濃いめ': null,
    };
    for (const name of Object.keys(expected).slice(0, -1)) await db.run(`INSERT INTO presets (name, pours, created_at) VALUES (?, '[]', 1)`, [name]);
    await init(db);
    const presets = await createRepository(db).listPresets();
    expect(Object.fromEntries(presets.filter(({ name }) => name !== 'いつもの').map(({ name, country }) => [name, country]))).toEqual(expected);
  });

  it('計測中の状態のプリセットにも、同じ生産国を入れる', async () => {
    const db = await database();
    await db.run(`UPDATE beans SET name = '濃いめ' WHERE id = 1`);
    await init(db);
    expect((await createRepository(db).loadTimerSession())?.preset).toEqual({ name: '濃いめ', country: 'kenya', pours: [] });
  });
});

describe('版 7 の同期の控えの移行', () => {
  it('生産国を入れても、直した時刻も、送り終えた印も変えず、ログインしていれば、サーバーの全件を受け取り直す', async () => {
    const db = await v7Database();
    await db.run(`UPDATE beans SET name = 'いつもの' WHERE id = 1`);
    await db.run('UPDATE presets SET grind = 20 WHERE id = 3');
    const before = await db.all('SELECT * FROM sync_records ORDER BY uid');
    await init(db);
    expect((await createRepository(db).listPresets()).map(({ name, country }) => [name, country])).toEqual([['濃いめ', null], ['いつもの', 'kenya']]);
    expect(await db.all('SELECT * FROM sync_records ORDER BY uid')).toEqual(before);
    expect(await db.all('SELECT * FROM sync_state')).toEqual([{ id: 1, cursor: 0, provider: 'google', synced_at: 600 }]);
  });

  it('ログインしていなければ、ログインしていないまま', async () => {
    const db = await v7Database();
    await db.exec('UPDATE sync_state SET cursor = NULL, provider = NULL, synced_at = NULL');
    await init(db);
    expect(await db.all('SELECT * FROM sync_state')).toEqual([{ id: 1, cursor: null, provider: null, synced_at: null }]);
  });
});

describe('版 0 のラップの移行', () => {
  it('抽出と計測中の状態のラップを投目にし、自分の味わいを人の味わいにする', async () => {
    const db = await v0Database();
    await init(db, 'ゆう');
    const repo = createRepository(db);
    expect(await repo.getBrew(1)).toEqual({
      id: 1, beanId: 1, startedAt: 1_000, durationSec: 151, beanWeight: 15, waterWeight: 250, grind: 10, waterTemp: 92, notes: '朝の一杯', invites: [],
      tastes: [{ personId: 1, taste: { strength: 1, bias: -1 }, notes: '' }],
      pours: [{ start: 0, end: null, water: 50 }, { start: 31, end: null, water: 150 }, { start: 62, end: null, water: null }],
    });
    expect(await repo.getBrew(2)).toMatchObject({ tastes: [], pours: [] });
    expect(await repo.getBrew(3)).toMatchObject({ tastes: [{ personId: 1, taste: { strength: 0, bias: 0 } }], pours: [{ start: 5, end: null, water: null }] });
    expect(await repo.loadTimerSession()).toEqual({
      beanId: 2, startedAt: 9_000, beanWeight: 15, waterWeight: 250, grind: null, waterTemp: 91,
      pours: [{ start: 12, end: null, water: 50 }, { start: 40, end: null, water: null }], preset: null,
    });
    expect(await peopleOf(db)).toHaveLength(1);
  });

  it('計測中の状態の豆が版 0 で消えていれば、豆なしで移す', async () => {
    const db = await v0Database();
    await db.run('UPDATE timer_session SET data = json_set(data, \'$.beanId\', 99)');
    await init(db);
    expect((await createRepository(db).loadTimerSession())?.beanId).toBeNull();
  });

  it.each([
    ['ラップが JSON でない', `UPDATE brews SET laps = 'x' WHERE id = 2`],
    ['ラップの形が違う', `UPDATE brews SET laps = '[{"number":1}]' WHERE id = 3`],
  ])('途中で失敗したら（%s）例外になり、版 0 のデータが残る', async (_, broken) => {
    const db = await v0Database();
    await db.exec(broken);
    const before = await dump(db);
    await expect(init(db)).rejects.toThrow();
    expect(await dump(db)).toEqual(before);
  });
});

describe('ゲストの移行', () => {
  /** 版 3 の、抽出が 1 時間おきに並ぶデータベース。rows は抽出ごとの、自分の味わいとゲスト。 */
  async function guestDatabase(rows: { taste?: [number, number]; guests: unknown[] }[]): Promise<Db> {
    const db = createRawTestDb();
    await db.exec(V2_SCHEMA);
    for (const [index, { taste, guests }] of rows.entries()) {
      await db.run(`INSERT INTO brews (started_at, pours, taste_strength, taste_bias, guests) VALUES (?, '[]', ?, ?, ?)`,
        [(index + 1) * 1_000, taste?.[0] ?? null, taste?.[1] ?? null, JSON.stringify(guests)]);
    }
    await db.exec('PRAGMA user_version = 3');
    return db;
  }
  const guest = (name: string, strength: number, bias: number, notes?: string) => ({ name, taste: { strength, bias }, ...(notes === undefined ? {} : { notes }) });
  const waiting = (name: string) => ({ name, taste: null, share: { id: 'a'.repeat(64), key: 'k', expiresAt: 10_000 } });
  const names = async (db: Db) => (await peopleOf(db)).map(({ name }) => name);

  it('版 1 のゲストを、同じ名前を 1 人にまとめて移す', async () => {
    const db = await v1Database();
    await init(db, 'ゆう');
    expect(await peopleOf(db)).toEqual([
      { id: 1, name: 'ゆう', created_at: expect.any(Number) }, { id: 2, name: 'ゲストA', created_at: 1_000 }, { id: 3, name: 'ゲストB', created_at: 1_000 },
    ]);
    expect(await tastesOf(db)).toEqual([[1, 'ゆう', 1, -1], [1, 'ゲストA', -1, 1], [1, 'ゲストB', 0, 0], [3, 'ゆう', 0, 0], [4, 'ゲストB', 0, 0]]);
  });

  it('届いたメモを保ち、入力待ちと期限切れのゲストは人だけを残す', async () => {
    const db = await v3Database();
    await init(db);
    expect(await names(db)).toEqual(['', 'ゲストA', '待っている人', 'ゲストB']);
    expect(await tastesOf(db)).toEqual([[1, '', 1, -1], [1, 'ゲストA', -1, 1, '香りがいい\n2 行目'], [3, '', 0, 0], [3, 'ゲストB', 0, 0]]);
    const repo = createRepository(db);
    expect((await repo.getBrew(1))?.invites).toEqual([]);
  });

  it('足した時刻は、並びによらず、その人が最初に出てくる抽出の開始時刻にする', async () => {
    const db = await guestDatabase([{ guests: [guest('A', 0, 0)] }, { guests: [guest('B', 0, 0)] }, { guests: [guest('A', 0, 1), waiting('C')] }]);
    await db.run('UPDATE brews SET started_at = 500 WHERE id = 3');
    await init(db);
    expect((await peopleOf(db)).slice(1)).toEqual([{ id: 2, name: 'A', created_at: 500 }, { id: 3, name: 'C', created_at: 500 }, { id: 4, name: 'B', created_at: 2_000 }]);
  });

  it('自分と同じ名前のゲストは、番号を付けた 1 人の別の人にし、どちらの味わいも残す', async () => {
    const db = await guestDatabase([{ taste: [1, 1], guests: [guest('ゆう', -1, 0, 'メモ')] }, { guests: [guest('ゆう', 0, 1)] }]);
    await init(db, 'ゆう');
    expect(await names(db)).toEqual(['ゆう', 'ゆう 2']);
    expect(await tastesOf(db)).toEqual([[1, 'ゆう', 1, 1], [1, 'ゆう 2', -1, 0, 'メモ'], [2, 'ゆう 2', 0, 1]]);
  });

  it('自分の名前を決めていなければ、「自分」という名前のゲストに番号を付ける。決めていれば、そのまま移す', async () => {
    const rows = [{ taste: [1, 1] as [number, number], guests: [guest('自分', -1, 0)] }, { guests: [guest('自分', 0, 1)] }];
    const unnamed = await guestDatabase(rows);
    await init(unnamed);
    expect(await names(unnamed)).toEqual(['', '自分 2']);
    expect(await tastesOf(unnamed)).toEqual([[1, '', 1, 1], [1, '自分 2', -1, 0], [2, '自分 2', 0, 1]]);
    const named = await guestDatabase(rows);
    await init(named, 'ゆう');
    expect(await names(named)).toEqual(['ゆう', '自分']);
  });

  it('1 つの抽出の中で名前が重なるゲストも、番号を付けて全員の味わいを残す', async () => {
    const db = await guestDatabase([{ guests: [guest('A', 0, 0), guest(' A', 1, 0), guest('A 2', -1, 0), guest('A', 0, 1)] }, { guests: [guest('A', -1, -1)] }]);
    await init(db);
    expect(await tastesOf(db)).toEqual([[1, 'A', 0, 0], [1, 'A 2', 1, 0], [1, 'A 2 2', -1, 0], [1, 'A 3', 0, 1], [2, 'A', -1, -1]]);
  });

  it('ゲストの途中で失敗したら例外になり、元のデータがすべて残る', async () => {
    const db = await guestDatabase([{ taste: [1, 1], guests: [guest('A', 0, 0)] }, { guests: [guest('A', 0, 0), guest('B', 2, 0)] }]);
    const before = await dump(db);
    const settings = createTestSettings('ゆう');
    await expect(initSchema(db, settings)).rejects.toThrow('CHECK');
    expect(await dump(db)).toEqual(before);
    expect(settings.items.size).toBe(1);
    await db.run(`UPDATE brews SET guests = '[]' WHERE id = 2`);
    await initSchema(db, settings);
    expect(await tastesOf(db)).toEqual([[1, 'ゆう', 1, 1], [1, 'A', 0, 0]]);
  });

  it('外の自分の名前を消せなければ例外になるが、移したデータはそろっている', async () => {
    const db = await guestDatabase([{ taste: [1, 1], guests: [guest('A', 0, 0)] }]);
    const settings = { ...createTestSettings('ゆう'), removeItemAsync: async () => { throw new Error('消せません'); } };
    await expect(initSchema(db, settings)).rejects.toThrow('消せません');
    expect(await version(db)).toBe(SCHEMA_VERSION);
    await initSchema(db, settings);
    expect(await names(db)).toEqual(['ゆう', 'A']);
  });

  it('抽出が多くても、すべての味わいを 1 つずつ保つ', async () => {
    const values = [-1, 0, 1];
    const rows = Array.from({ length: 2_000 }, (_, index) => ({
      taste: index % 4 === 0 ? undefined : [values[index % 3], values[(index + 1) % 3]] as [number, number],
      guests: Array.from({ length: index % 4 }, (__, at) => guest(`人${(index + at) % 7}`, values[(index + at) % 3], values[at % 3], index % 5 === 0 ? `メモ ${index}` : undefined)),
    }));
    const db = await guestDatabase(rows);
    await init(db, 'ゆう');
    expect(await names(db)).toHaveLength(8);
    const expected = rows.flatMap(({ taste, guests }, index) => [
      ...(taste === undefined ? [] : [[index + 1, 'ゆう', ...taste]]),
      ...guests.map(({ name, taste: { strength, bias }, notes }) => [index + 1, name, strength, bias, ...(notes === undefined ? [] : [notes])]),
    ]);
    expect(await tastesOf(db)).toEqual(expected);
  });
});
