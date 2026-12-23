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

/**
 * 渡された仕事を 1 つずつ、渡された順に行う入り口を作る。前の仕事が失敗しても、次の仕事は行う。
 * 接続は 1 つなので、トランザクションの途中に、ほかの操作の読み書きが混ざらないようにするために使う。
 */
export function createQueue(): <T>(work: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (work) => {
    const result = last.then(work);
    last = result.catch(() => undefined);
    return result;
  };
}

/** base か、それが使えなければ後ろに 2 からの番号を付けた名前（「ゆい 2」）のうち、最初に使えるもの。 */
export async function availableName(base: string, taken: (name: string) => boolean | Promise<boolean>): Promise<string> {
  let name = base;
  for (let number = 2; await taken(name); number += 1) name = `${base} ${number}`;
  return name;
}
