import { availableName, personLabel, SELF_ID } from '../domain/people';
import type { Pour, Taste } from '../domain/types';
import { inTransaction, type Db } from './db';

/** この版のアプリが扱うデータベースの版（PRAGMA user_version）。 */
export const SCHEMA_VERSION = 8;

const BREWS = `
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
    notes TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX brews_bean_id ON brews(bean_id);
  CREATE INDEX brews_started_at ON brews(started_at);
`;

// 飲む人。自分の名前だけは空でよく、ほかは空にできず、全員の中で重ならない。
const PEOPLE = `
  CREATE TABLE people (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE CHECK (length(name) > 0 OR id = ${SELF_ID}),
    created_at INTEGER NOT NULL
  );
`;

// 味わいと、自分のほかの人への招待。どちらも抽出と人の組ごとに 1 行で、抽出か人を消すと一緒に消える。
const TASTES = `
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
    person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE CHECK (person_id <> ${SELF_ID}),
    url TEXT NOT NULL,
    key TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    received_at INTEGER NOT NULL,
    UNIQUE (brew_id, person_id)
  );
  CREATE INDEX invites_person_id ON invites(person_id);
`;

// 淹れ方のプリセット。名前は重ならず、選んでいる（selected が 1 の）行は 1 つまで。country は、登録したときの豆の生産国。
const PRESETS = `
  CREATE TABLE presets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE CHECK (length(name) > 0),
    bean_weight REAL CHECK (bean_weight IS NULL OR bean_weight > 0),
    water_weight REAL CHECK (water_weight IS NULL OR water_weight > 0),
    grind REAL,
    water_temp REAL,
    pours TEXT NOT NULL,
    selected INTEGER NOT NULL DEFAULT 0 CHECK (selected IN (0, 1)),
    created_at INTEGER NOT NULL,
    country TEXT
  );
  CREATE UNIQUE INDEX presets_selected ON presets(selected) WHERE selected = 1;
`;

const TABLES_SQL = `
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
  ${BREWS}
  ${PEOPLE}
  ${TASTES}
  ${PRESETS}
  CREATE TABLE timer_session (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    data TEXT NOT NULL
  );
`;

/** 同期する記録の種類と、その列。ほかの記録を指すものは、指される種類より後に並べる。プリセットを選んでいるかどうかは、端末ごとの値なので含めない。 */
export const SYNCED = {
  people: ['name', 'created_at'],
  beans: ['name', 'roaster', 'country', 'region', 'farm', 'variety', 'process', 'roast', 'price_jpy', 'notes', 'created_at', 'updated_at'],
  presets: ['name', 'country', 'bean_weight', 'water_weight', 'grind', 'water_temp', 'pours', 'created_at'],
  brews: ['bean_id', 'started_at', 'duration_sec', 'bean_weight', 'water_weight', 'grind', 'water_temp', 'pours', 'notes'],
  tastes: ['strength', 'bias', 'notes'],
};

/** 自分の、同期で使う番号。どの端末でも同じ。 */
export const SELF_UID = 'self';

/** 最初のプリセットの、同期で使う番号。どの端末でも同じなので、何台で入れても 1 つになる。 */
export const FIRST_PRESET_UID = '0f000000000000000000000000000001';

/**
 * 最初のプリセットの、最後に直した時刻。入れたまま触れていなければ 0、触れないまま消したら 1 にする。
 * どちらも本当の時刻より古いので、ほかの端末で直した内容を、上書きも削除もしない。
 */
export const UNTOUCHED = 0;
export const UNTOUCHED_DELETED = 1;

/** ログインしていない状態にする SQL。 */
export const SIGN_OUT = 'UPDATE sync_state SET cursor = NULL, provider = NULL, synced_at = NULL';

/** 番号の列 id を持つ種類。味わいだけは、抽出と人の組で決まる。 */
const NUMBERED = ['people', 'beans', 'presets', 'brews'] as const;

const NOW = `CAST(unixepoch('subsec') * 1000 AS INTEGER)`;
// 直した時刻は、時計が戻っても、直すたびに必ず大きくなる。
const EDITED = `edited_at = MAX(edited_at + 1, ${NOW}), sent = 0`;

/** 同期する列のどれかが変わったか。豆を消して豆なしになった抽出は、変わったとみなさない。 */
const changed = (kind: keyof typeof SYNCED) => {
  const old = SYNCED[kind].map((column) => (column === 'bean_id' ? '(SELECT id FROM beans WHERE id = OLD.bean_id)' : `OLD.${column}`));
  return `(${old.join(', ')}) IS NOT (${SYNCED[kind].map((column) => `NEW.${column}`).join(', ')})`;
};

const editedTrigger = (kind: (typeof NUMBERED)[number]) => `
  CREATE TRIGGER ${kind}_edited AFTER UPDATE ON ${kind} WHEN ${changed(kind)} BEGIN
    UPDATE sync_records SET ${EDITED} WHERE kind = '${kind}' AND row_id = NEW.id;
  END;
`;

const numberedTriggers = (kind: (typeof NUMBERED)[number]) => `
  CREATE TRIGGER ${kind}_added AFTER INSERT ON ${kind} BEGIN
    INSERT INTO sync_records (kind, row_id) VALUES ('${kind}', NEW.id);
  END;
  ${editedTrigger(kind)}
  CREATE TRIGGER ${kind}_deleted AFTER DELETE ON ${kind} BEGIN
    UPDATE sync_records SET ${EDITED}, deleted = 1 WHERE kind = '${kind}' AND row_id = OLD.id;
  END;
`;

/** 味わいの行 row の uid。 */
const tasteUid = (row: string) => `(
      (SELECT uid FROM sync_records WHERE kind = 'brews' AND row_id = ${row}.brew_id) || '.' ||
      (SELECT uid FROM sync_records WHERE kind = 'people' AND row_id = ${row}.person_id)
    )`;

/** すでにある記録の uid を作る値。種類の番号と、作った時刻の列。editedAt は、最後に直した時刻とみなす列。 */
const EXISTING = {
  people: { code: 1, madeAt: 'created_at', editedAt: 'created_at' },
  beans: { code: 2, madeAt: 'created_at', editedAt: 'updated_at' },
  presets: { code: 3, madeAt: 'created_at', editedAt: 'created_at' },
  brews: { code: 4, madeAt: 'started_at', editedAt: 'started_at' },
};

/**
 * すでにある記録に番号を付ける。バックアップや転送で同じデータを持つ 2 台が、別々に版を上げても同じ記録とわかるように、uid は乱数にせず、種類・作った時刻・端末の中の番号から作る。
 * 直した時刻も中身から決める。版を上げた時刻にすると、あとから上げた端末の古い中身が、先に上げた端末での直しより新しいことになる。
 */
const numberExisting = (kind: (typeof NUMBERED)[number]) => {
  const { code, madeAt, editedAt } = EXISTING[kind];
  return `INSERT INTO sync_records (uid, kind, row_id, edited_at) SELECT printf('%02x%016x%014x', ${code}, ${madeAt}, id), '${kind}', id, ${editedAt} FROM ${kind};`;
};

// 同期の控え。記録 1 件ごとに、どの端末でも同じ番号 uid と、いまの中身を送り終えたかの印を持つ。消した記録の行も残す。
// 控えを作ったあとの記録には、トリガーが乱数の番号を付ける。
// sync_state の cursor はサーバーから受け取り終えた続き番号、provider は紐付いている相手（コンマ区切り）、synced_at は最後に同期を終えた時刻。ログインしていなければ、どれも null。
const SYNC = `
  CREATE TABLE sync_records (
    uid TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
    kind TEXT NOT NULL,
    row_id INTEGER,
    edited_at INTEGER NOT NULL DEFAULT (${NOW}),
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
  ${NUMBERED.map(numberExisting).join('\n  ')}
  UPDATE sync_records SET uid = '${SELF_UID}' WHERE kind = 'people' AND row_id = ${SELF_ID};
  INSERT INTO sync_records (uid, kind, edited_at) SELECT ${tasteUid('tastes')}, 'tastes', started_at FROM tastes JOIN brews ON brews.id = brew_id;
  ${NUMBERED.map(numberedTriggers).join('')}
  CREATE TRIGGER tastes_added AFTER INSERT ON tastes BEGIN
    INSERT INTO sync_records (uid, kind) VALUES (${tasteUid('NEW')}, 'tastes') ON CONFLICT (uid) DO UPDATE SET ${EDITED}, deleted = 0;
  END;
  CREATE TRIGGER tastes_edited AFTER UPDATE ON tastes WHEN ${changed('tastes')} BEGIN
    UPDATE sync_records SET ${EDITED} WHERE uid = ${tasteUid('NEW')};
  END;
  CREATE TRIGGER tastes_deleted AFTER DELETE ON tastes BEGIN
    UPDATE sync_records SET ${EDITED}, deleted = 1 WHERE uid = ${tasteUid('OLD')};
  END;
`;

/** 前の版の表。 */
const oldTables = (version: number) => ['beans', 'brews', 'timer_session', ...(version >= 4 ? ['people', 'tastes'] : []), ...(version >= 5 ? ['invites'] : []), ...(version >= 6 ? ['presets'] : []), ...(version >= 7 ? ['sync_records', 'sync_state'] : [])];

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

/** 版 0 の抽出と計測中の状態のラップを、版 1 からの投目の形に書き換える。予定の注湯の手順は捨てる。計測中の豆が消えていれば豆なしにする。 */
async function convertLaps(db: Db): Promise<void> {
  for (const { id, laps } of await db.all<{ id: number; laps: string }>('SELECT id, laps FROM brews')) {
    await db.run('UPDATE brews SET pours = ? WHERE id = ?', [JSON.stringify(lapsToPours(JSON.parse(laps), `brew ${id}`)), id]);
  }
  const sessions = await db.all<{ data: string }>('SELECT data FROM timer_session WHERE id = 1');
  if (!sessions[0]) return;
  const { laps, ...old } = JSON.parse(sessions[0].data) as Record<string, unknown>;
  const beanExists = (await db.all('SELECT id FROM beans WHERE id = ?', [old.beanId as number])).length === 1;
  const session = { ...old, beanId: beanExists ? old.beanId : null, pours: lapsToPours(laps, 'timer session') };
  await db.run('UPDATE timer_session SET data = ? WHERE id = 1', [JSON.stringify(session)]);
}

/** 版 1〜3 の抽出が持つゲスト。味わいがないのは、入力を頼んで待っていた人。 */
type OldGuest = { name: string; taste: Taste | null; notes?: string };

/**
 * 版 1〜3 のゲストを、古い抽出から順に人と味わいにする。同じ名前は 1 人にまとめ、足した時刻はその人が最初に出てくる抽出の開始時刻にする。
 * 自分と同じ名前（自分の名前を決めていなければ「自分」）のゲストと、1 つの抽出の中で重なる名前のゲストは、名前の後ろに番号を付けた別の人にして、味わいを失わない。
 * 味わいのないゲストは、人だけを残す。
 */
async function migrateGuests(db: Db, selfName: string): Promise<void> {
  const ids = new Map([[personLabel({ name: selfName }), SELF_ID]]);
  const rows = await db.all<{ id: number; started_at: number; guests: string }>(`SELECT id, started_at, guests FROM brews_old WHERE guests <> '[]' ORDER BY started_at, id`);
  for (const { id: brewId, started_at: startedAt, guests } of rows) {
    const taken = new Set<number | undefined>([SELF_ID]);
    for (const { name: guestName, taste, notes = '' } of JSON.parse(guests) as OldGuest[]) {
      const name = availableName(guestName.trim(), (candidate) => taken.has(ids.get(candidate)));
      const id = ids.get(name) ?? (await db.run('INSERT INTO people (name, created_at) VALUES (?, ?)', [name, startedAt])).lastInsertId;
      ids.set(name, id);
      taken.add(id);
      if (taste === null) continue;
      await db.run('INSERT INTO tastes (brew_id, person_id, strength, bias, notes) VALUES (?, ?, ?, ?, ?)', [brewId, id, taste.strength, taste.bias, notes]);
    }
  }
}

const KEPT_COLUMNS = 'id, bean_id, started_at, duration_sec, bean_weight, water_weight, grind, water_temp, pours, notes';

/**
 * 版 0〜7 → 版 8。版 4 までは、先に brews と味わいの表を作り直す。版 5 までは、プリセットの表を作り、計測中の状態を、プリセットを選んでいないものにする。版 6 からは、プリセットに生産国を足す。
 * 版 6 までは同期の控えを作り、版 7 は控えをそのまま使う。
 */
async function migrate(db: Db, version: number, selfName: string): Promise<void> {
  if (version === 0) await convertLaps(db);
  if (version < 5) await rebuildBrews(db, version, selfName);
  if (version < 6) {
    await db.exec(`
      ${PRESETS}
      UPDATE timer_session SET data = json_set(data, '$.preset', NULL);
    `);
  } else await addPresetCountry(db);
  const broken = await db.all('PRAGMA foreign_key_check');
  if (broken.length > 0) throw new Error(`Foreign key check failed after migration: ${JSON.stringify(broken)}`);
  if (version < 7) await db.exec(SYNC);
  else {
    // 版 7 のあいだに届いた写しの生産国は書いていないので、サーバーの全件を受け取り直す
    await db.exec(`
      DROP TRIGGER presets_edited;
      ${editedTrigger('presets')}
      UPDATE sync_state SET cursor = 0 WHERE cursor IS NOT NULL;
    `);
  }
}

/**
 * 版 6 と版 7 のプリセットに生産国の列を足し、名前が同じ豆の生産国を入れる。同じ名前の豆がなければ、登録したときに付いた後ろの番号を除いて探す。豆がないか、生産国が 1 つに決まらなければ null。
 * 計測中の状態のプリセットにも、同じ名前のプリセットの生産国を入れる。
 */
async function addPresetCountry(db: Db): Promise<void> {
  await db.exec('ALTER TABLE presets ADD COLUMN country TEXT');
  const beans = await db.all<{ name: string; country: string | null }>('SELECT name, country FROM beans');
  for (const { id, name } of await db.all<{ id: number; name: string }>('SELECT id, name FROM presets')) {
    const named = [name, name.replace(/ \d+$/, '')].map((beanName) => beans.filter((bean) => bean.name === beanName)).find((found) => found.length > 0) ?? [];
    const countries = new Set(named.flatMap(({ country }) => country ?? []));
    if (countries.size === 1) await db.run('UPDATE presets SET country = ? WHERE id = ?', [...countries, id]);
  }
  await db.exec(`
    UPDATE timer_session SET data = json_set(data, '$.preset.country', (SELECT country FROM presets WHERE name = json_extract(data, '$.preset.name')))
    WHERE json_type(data, '$.preset') = 'object'
  `);
}

/**
 * 版 0〜4 の brews と味わいの表を作り直す。版 3 までは、自分の名前を人として入れ、抽出が持つ味わいを人ごとの表に分ける。
 * 版 4 は、人をそのまま残し、味わいを写す。版 4 の抽出が持つ招待は写さない。
 * 番号の続き（sqlite_sequence）は元の表のものを引き継ぎ、消した抽出の番号を使い回さない。
 * beans は作り直さないので、豆の外部キーの連鎖で抽出が消えることはない。
 */
async function rebuildBrews(db: Db, version: number, selfName: string): Promise<void> {
  await db.exec(`
    ALTER TABLE brews RENAME TO brews_old;
    DROP INDEX brews_bean_id;
    DROP INDEX brews_started_at;
    ${version === 4 ? 'ALTER TABLE tastes RENAME TO tastes_old; DROP INDEX tastes_person_id;' : PEOPLE}
    ${BREWS}
    ${TASTES}
    INSERT INTO brews (${KEPT_COLUMNS}) SELECT ${KEPT_COLUMNS} FROM brews_old;
    DELETE FROM sqlite_sequence WHERE name = 'brews';
    UPDATE sqlite_sequence SET name = 'brews' WHERE name = 'brews_old';
  `);
  if (version === 4) {
    await db.exec(`
      INSERT INTO tastes (brew_id, person_id, strength, bias, notes) SELECT brew_id, person_id, strength, bias, notes FROM tastes_old ORDER BY rowid;
      DROP TABLE tastes_old;
    `);
  } else {
    await insertSelf(db, selfName);
    await db.exec(`
      INSERT INTO tastes (brew_id, person_id, strength, bias)
      SELECT id, ${SELF_ID}, taste_strength, taste_bias FROM brews_old WHERE taste_strength IS NOT NULL ORDER BY id;
    `);
    if (version > 0) await migrateGuests(db, selfName);
  }
  await db.exec('DROP TABLE brews_old');
}

async function insertSelf(db: Db, name: string): Promise<void> {
  await db.run('INSERT INTO people (id, name, created_at) VALUES (?, ?, ?)', [SELF_ID, name, Date.now()]);
}

async function userVersion(db: Db): Promise<number> {
  const rows = await db.all<{ user_version: number }>('PRAGMA user_version');
  return rows[0].user_version;
}

/** データベースの外の置き場所。版 3 までの自分の名前と、いまは使わない印 `guideDone` が残っていることがある。 */
export type OldSettings = { getItemAsync: (key: string) => Promise<string | null>; removeItemAsync: (key: string) => Promise<unknown> };
const OLD_SELF_NAME = 'selfName';
const UNUSED_MARK = 'guideDone';

/**
 * 起動のたびに呼ぶ。版を見て、新規なら版 8 の表を作り、版 0〜7 なら 1 つのトランザクションで版 8 に上げる。版 8 なら何もしない。
 * 版が新しすぎる・表がそろっていない・移行に失敗したときは例外（移行の失敗では、元のデータと、データベースの外の自分の名前が残る）。
 * 外の自分の名前と使わない印は、移し終えてから消す。
 * 外部キー制約は接続ごとの設定なので、最後に必ず有効にする。
 */
export async function initSchema(db: Db, settings: OldSettings): Promise<void> {
  const version = await userVersion(db);
  if (version < 0) throw new Error(`Database version ${version} is not supported`);
  if (version > SCHEMA_VERSION) {
    throw new Error(`Database version ${version} is newer than this app supports (${SCHEMA_VERSION})`);
  }
  if (version === SCHEMA_VERSION) {
    await db.exec('PRAGMA foreign_keys = ON');
    return;
  }
  const tables = oldTables(version);
  const existing = (await db.all<{ name: string }>(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${tables.map(() => '?').join(', ')})`,
    tables,
  )).length;
  // 版 0 だけは、表が 1 つもなければ新規
  if (existing !== tables.length && !(version === 0 && existing === 0)) {
    throw new Error(`Database version ${version} has ${existing} of ${tables.length} tables`);
  }
  const selfName = (await settings.getItemAsync(OLD_SELF_NAME) ?? '').trim();
  // 表の作り直しの間は外部キーを止める（トランザクションの中では切り替えられない）
  await db.exec('PRAGMA foreign_keys = OFF');
  try {
    await inTransaction(db, async () => {
      if (existing === 0) {
        await db.exec(TABLES_SQL);
        await insertSelf(db, selfName);
        await db.exec(SYNC);
      } else await migrate(db, version, selfName);
      await db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    });
  } finally {
    await db.exec('PRAGMA foreign_keys = ON');
  }
  await settings.removeItemAsync(OLD_SELF_NAME);
  await settings.removeItemAsync(UNUSED_MARK);
}
