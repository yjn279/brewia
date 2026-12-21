import { DatabaseSync } from 'node:sqlite';
import type { Db, SqlParam } from './db';
import { initSchema } from './schema';

/** テスト専用: メモリ上の node:sqlite を、表を作らないまま Db として使う。アプリ本体からは読み込まない。 */
export function createRawTestDb(): Db {
  const native = new DatabaseSync(':memory:');
  return {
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
}

/** テスト専用: 版 1 の表を作ったメモリ上のデータベース。 */
export async function createTestDb(): Promise<Db> {
  const db = createRawTestDb();
  await initSchema(db);
  return db;
}
