import type { Db } from './db';

// 起動のたびに呼んでよい（冪等）。外部キー制約は接続ごとの設定なので、ここで有効にする。
export async function initSchema(db: Db): Promise<void> {
  await db.exec(`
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
  `);
}
