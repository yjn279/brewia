// サーバーの失敗の記録。Workers Logs に 1 件につき 1 行だけ残す。
// 残すのは、道筋の名前（routes に書いた決まった語）・種類・状態の番号・例外の型の名前だけ。
// URL・IP アドレス・ヘッダー・本文・鍵・例外の文は、どれも入れない。

type Kind = 'exception' | 'limit' | 'failure';

// 上限に当たったもの（429・413）、想定外の失敗（5xx。相手のサービスの失敗の 502 を含む）。それ以外の状態は記録しない。
function kindOf(status: number): Kind | null {
  if (status === 429 || status === 413) return 'limit';
  return status >= 500 ? 'failure' : null;
}

export function report(route: string, status: number): void {
  const kind = kindOf(status);
  if (kind === 'limit') console.warn({ route, kind, status });
  else if (kind) console.error({ route, kind, status });
}

// 例外の文は、値や URL を含みうるので残さず、型の名前だけを残す。
export function reportException(route: string, error: unknown): void {
  console.error({ route, kind: 'exception', status: 500, error: error instanceof Error ? error.name : typeof error });
}
