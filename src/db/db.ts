export type SqlParam = string | number | null

/** リポジトリが必要とする最小の SQLite 操作。アプリでは expo-sqlite、テストでは node:sqlite に差し替える。 */
export interface Db {
  exec(sql: string): Promise<void>
  run(sql: string, params?: SqlParam[]): Promise<{ changes: number; lastInsertId: number }>
  all<T>(sql: string, params?: SqlParam[]): Promise<T[]>
}

/** 1 つのトランザクションで行う。失敗したら巻き戻して、その失敗を投げ直す。 */
export async function inTransaction(db: Db, work: () => Promise<void>): Promise<void> {
  await db.exec('BEGIN');
  try {
    await work();
    await db.exec('COMMIT');
  } catch (cause) {
    await db.exec('ROLLBACK');
    throw cause;
  }
}
