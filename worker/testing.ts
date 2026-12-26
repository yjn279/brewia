import type { Env } from './index';

/** テスト専用: 回数を数えて limit 回まで通す、回数の上限の偽物。 */
export function fakeLimiter(limit: number): Env['ISSUE_LIMITER'] {
  const counts = new Map<string, number>();
  return {
    limit: async ({ key }) => {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { success: count <= limit };
    },
  };
}

/** テスト専用: used のほかに触れたら失敗する Env。 */
export function fakeEnv(used: Partial<Env>): Env {
  return new Proxy(used, {
    get(target, name) {
      if (name in target) return target[name as keyof Env];
      throw new Error(`使わないはずの ${String(name)} に触れました`);
    },
  }) as Env;
}

/** テスト専用: 端末の通信が切れることのない、Worker の ctx。 */
export const fakeCtx = { waitUntil: () => {} };
