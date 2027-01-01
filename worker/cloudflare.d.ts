// Workers の実行環境が持つモジュールのうち、使うものだけの型。
declare module 'cloudflare:workers' {
  export type DurableObjectState = {
    id: { name: string };
    blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
    storage: {
      kv: {
        get<T>(key: string): T | undefined;
        put(key: string, value: unknown): void;
      };
      sql: {
        databaseSize: number;
        exec<Row>(query: string, ...bindings: (string | number)[]): { toArray(): Row[] };
      };
      transactionSync(callback: () => void): void;
      transaction<T>(closure: () => Promise<T>): Promise<T>;
      setAlarm(at: number): Promise<void>;
      deleteAlarm(): Promise<void>;
      deleteAll(): Promise<void>;
    };
  };

  export class DurableObject<Env = unknown> {
    constructor(ctx: DurableObjectState, env: Env);
    protected ctx: DurableObjectState;
    protected env: Env;
  }
}
