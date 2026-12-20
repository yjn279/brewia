import type { Pour } from '../domain/types';
import type { Db } from './db';

/** この版のアプリが扱うデータベースの版（PRAGMA user_version）。 */
export const SCHEMA_VERSION = 1;

const BREWS_TABLE = `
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
`;

const V1_TABLES = `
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
  ${BREWS_TABLE}
  CREATE TABLE timer_session (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    data TEXT NOT NULL
  );
`;

const TABLES = ['beans', 'brews', 'timer_session'];

/** 1 つのトランザクションで行う。失敗したら巻き戻して、その失敗を投げ直す。 */
async function inTransaction(db: Db, work: () => Promise<void>): Promise<void> {
  await db.exec('BEGIN');
  try {
    await work();
    await db.exec('COMMIT');
  } catch (cause) {
    await db.exec('ROLLBACK');
    throw cause;
  }
}

/** 版 0 のラップ 1 件 { number, seconds, water }。形が違えば例外。 */
type V0Lap = { number: number; seconds: number; water: number | null }

function v0Laps(value: unknown, where: string): V0Lap[] {
  const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (!Array.isArray(value)) throw new Error(`Version 0 laps are not an array: ${where}`);
  return value.map((lap: unknown) => {
    if (typeof lap !== 'object' || lap === null) throw new Error(`Version 0 lap is not an object: ${where}`);
    const { number, seconds, water } = lap as Record<string, unknown>;
    if (!isNumber(number) || !isNumber(seconds) || !(water === null || isNumber(water))) {
      throw new Error(`Version 0 lap has an unexpected shape: ${where}`);
    }
    return { number, seconds, water };
  });
}

/** 版 0 のラップを投目にする。並びは何投目かの順、注ぎ始めはラップの秒、注ぎ終わりは未記録、累計湯量はラップの湯量。 */
function lapsToPours(laps: unknown, where: string): Pour[] {
  return v0Laps(laps, where)
    .sort((a, b) => a.number - b.number)
    .map((lap) => ({ start: lap.seconds, end: null, water: lap.water }));
}

type V0BrewRow = {
  id: number
  bean_id: number
  started_at: number
  duration_sec: number
  bean_weight: number
  water_weight: number
  grind: number | null
  water_temp: number | null
  laps: string
  notes: string
  taste_strength: number | null
  taste_bias: number | null
}

/**
 * 版 0 → 版 1。brews を作り直し（豆は null 可で豆を消すと豆なし、豆量・湯量は null 可、投目とゲストの味わいの列）、
 * ラップを投目に移し、予定の注湯の手順は捨て、ゲストの味わいは空で始める。計測中の状態も同じ規則で移す。
 * beans は作り直さないので、豆の外部キーの連鎖で抽出が消えることはない。
 */
async function migrateV0ToV1(db: Db): Promise<void> {
  const rows = await db.all<V0BrewRow>('SELECT * FROM brews ORDER BY id');
  await db.exec('ALTER TABLE brews RENAME TO brews_v0; DROP INDEX brews_bean_id; DROP INDEX brews_started_at;');
  await db.exec(BREWS_TABLE);
  for (const row of rows) {
    const pours = lapsToPours(JSON.parse(row.laps), `brew ${row.id}`);
    await db.run(
      `INSERT INTO brews (id, bean_id, started_at, duration_sec, bean_weight, water_weight, grind, water_temp, pours, notes, taste_strength, taste_bias, guests)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]')`,
      [row.id, row.bean_id, row.started_at, row.duration_sec, row.bean_weight, row.water_weight, row.grind, row.water_temp,
        JSON.stringify(pours), row.notes, row.taste_strength, row.taste_bias],
    );
  }
  await db.exec('DROP TABLE brews_v0');

  const sessions = await db.all<{ data: string }>('SELECT data FROM timer_session WHERE id = 1');
  if (sessions[0]) {
    const old = JSON.parse(sessions[0].data) as Record<string, unknown>;
    const beanExists = (await db.all('SELECT id FROM beans WHERE id = ?', [old.beanId as number])).length === 1;
    const session = {
      beanId: beanExists ? old.beanId : null,
      startedAt: old.startedAt,
      beanWeight: old.beanWeight,
      waterWeight: old.waterWeight,
      grind: old.grind,
      waterTemp: old.waterTemp,
      pours: lapsToPours(old.laps, 'timer session'),
    };
    await db.run('UPDATE timer_session SET data = ? WHERE id = 1', [JSON.stringify(session)]);
  }

  const broken = await db.all('PRAGMA foreign_key_check');
  if (broken.length > 0) throw new Error(`Foreign key check failed after migration: ${JSON.stringify(broken)}`);
}

async function userVersion(db: Db): Promise<number> {
  const rows = await db.all<{ user_version: number }>('PRAGMA user_version');
  return rows[0].user_version;
}

/**
 * 起動のたびに呼ぶ。版を見て、新規なら版 1 の表を作り、版 0（ビルド 1 のデータ）なら 1 回で版 1 に上げる。
 * 版 1 なら何もしない。版が新しすぎる・表がそろっていない・移行に失敗したときは例外（移行の失敗では元のデータが残る）。
 * 外部キー制約は接続ごとの設定なので、最後に必ず有効にする。
 */
export async function initSchema(db: Db): Promise<void> {
  const version = await userVersion(db);
  if (version > SCHEMA_VERSION) {
    throw new Error(`Database version ${version} is newer than this app supports (${SCHEMA_VERSION})`);
  }
  if (version === SCHEMA_VERSION) {
    await db.exec('PRAGMA foreign_keys = ON');
    return;
  }
  const existing = (await db.all<{ name: string }>(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${TABLES.map(() => '?').join(', ')})`,
    TABLES,
  )).length;
  if (existing !== 0 && existing !== TABLES.length) {
    throw new Error(`Database version ${version} has ${existing} of ${TABLES.length} tables`);
  }
  // 表の作り直しの間は外部キーを止める（トランザクションの中では切り替えられない）
  await db.exec('PRAGMA foreign_keys = OFF');
  try {
    await inTransaction(db, async () => {
      if (existing === 0) await db.exec(V1_TABLES);
      else await migrateV0ToV1(db);
      await db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    });
  } finally {
    await db.exec('PRAGMA foreign_keys = ON');
  }
}
