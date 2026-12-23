import { openDatabaseAsync } from 'expo-sqlite';
import Settings from 'expo-sqlite/kv-store';
import type { Db } from './db';
import { initSchema } from './schema';

const DATABASE_NAME = 'brewia.db';

async function open(): Promise<Db> {
  const native = await openDatabaseAsync(DATABASE_NAME);
  const db: Db = {
    exec: (sql) => native.execAsync(sql),
    run: async (sql, params = []) => {
      const result = await native.runAsync(sql, params);
      return { changes: result.changes, lastInsertId: result.lastInsertRowId };
    },
    all: (sql, params = []) => native.getAllAsync(sql, params),
  };
  await initSchema(db, Settings);
  return db;
}

let opened: Promise<Db> | null = null;

/** アプリの SQLite 接続。初回に開いてスキーマを初期化し、以後は同じ接続を返す。 */
export function getDb(): Promise<Db> {
  opened ??= open();
  return opened;
}
