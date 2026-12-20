export type SqlParam = string | number | null

/** リポジトリが必要とする最小の SQLite 操作。アプリでは expo-sqlite、テストでは node:sqlite に差し替える。 */
export interface Db {
  exec(sql: string): Promise<void>
  run(sql: string, params?: SqlParam[]): Promise<{ changes: number; lastInsertId: number }>
  all<T>(sql: string, params?: SqlParam[]): Promise<T[]>
}
