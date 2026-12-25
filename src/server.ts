// サーバー（worker/）との通信の、共通の決まり。

/** 公開ページとサーバーのある場所。画面のテスト（e2e/run.sh）は、ビルドのときに手元の偽のサーバーへ替える。 */
export const SITE_URL = process.env.EXPO_PUBLIC_SITE_URL ?? 'https://brewia.yjn279.workers.dev/';

/** 通信。fetch と同じ形で、テストでは差し替える。 */
export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

/** 通信を待つ長さの上限（ミリ秒）。 */
const TIME_LIMIT = 10_000;

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/**
 * 通信して、応答が決まった状態のどれかのときだけ返す。timeLimit までに本文を読み終えなければ、打ち切って失敗にする。失敗は、URL・鍵・本文を含まない決まった文と状態の番号だけの例外にする
 * （例外はそのままログに残るため）。
 */
export async function send(fetcher: Fetcher, path: string, init: RequestInit, statuses: readonly number[], what: string, timeLimit = TIME_LIMIT): Promise<Response> {
  let response: Response;
  try {
    response = await fetcher(`${SITE_URL}${path}`, { ...init, signal: AbortSignal.timeout(timeLimit) });
  } catch {
    throw new Error(`${what} request failed`);
  }
  if (!statuses.includes(response.status)) throw new Error(`${what} failed with status ${response.status}`);
  return response;
}

/** 本文を JSON で読む。失敗の例外に本文を含めない。 */
export async function jsonOf(response: Response, what: string): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new Error(`${what} returned a body that could not be read as JSON`);
  }
}
