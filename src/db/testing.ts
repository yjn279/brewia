import { DatabaseSync } from 'node:sqlite';
import type { Db, SqlParam } from './db';
import { initSchema } from './schema';

/** テスト専用: メモリ上の node:sqlite を Db として使う。アプリ本体からは読み込まない。 */
export async function createTestDb(): Promise<Db> {
  const native = new DatabaseSync(':memory:');
  const db: Db = {
    exec: async (sql) => {
      native.exec(sql);
    },
    run: async (sql, params: SqlParam[] = []) => {
      const result = native.prepare(sql).run(...params);
      return { changes: Number(result.changes), lastInsertId: Number(result.lastInsertRowid) };
    },
    all: async <T>(sql: string, params: SqlParam[] = []) =>
      native.prepare(sql).all(...params) as T[],
  };
  await initSchema(db);
  return db;
}
