// Workers の実行環境が持つモジュールのうち、使うものだけの型。
declare module 'cloudflare:workers' {
  export type DurableObjectState = {
    storage: {
      kv: {
        get<T>(key: string): T | undefined;
        put(key: string, value: unknown): void;
      };
      setAlarm(at: number): Promise<void>;
      deleteAlarm(): Promise<void>;
      deleteAll(): Promise<void>;
    };
  };

  export class DurableObject {
    constructor(ctx: DurableObjectState);
    protected ctx: DurableObjectState;
  }
}
