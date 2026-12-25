import { DatabaseSync } from 'node:sqlite';
import type { Db, SqlParam } from './db';
import { initSchema } from './schema';

/** テスト専用: node:sqlite（渡さなければメモリ上の新しいもの）を、表を作らないまま Db として使う。アプリ本体からは読み込まない。 */
export function createRawTestDb(native = new DatabaseSync(':memory:')): Db {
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

/** テスト専用: 版 3 までの自分の名前の置き場所。selfName が null なら決めていない。 */
export function createTestSettings(selfName: string | null = null) {
  const items = new Map(selfName === null ? [] : [['selfName', selfName]]);
  return {
    items,
    getItemAsync: async (key: string) => items.get(key) ?? null,
    removeItemAsync: async (key: string) => items.delete(key),
  };
}

/** テスト専用: いまの版の表を作ったデータベース。 */
export async function createTestDb(native?: DatabaseSync): Promise<Db> {
  const db = createRawTestDb(native);
  await initSchema(db, createTestSettings());
  return db;
}
