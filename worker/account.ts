// 利用者 1 人の、記録の写しとログイン中の鍵を持つ Durable Object。アカウント名ごとに 1 つある。
import { DurableObject } from 'cloudflare:workers';
import { constantTimeEqual } from './invite';
import { json, parseJson, parseObject } from './payload';

const MAX_CHANGES = 200;
const MAX_DATA_BYTES = 64 * 1024;
// 置き場がこれより大きくなったら、記録を受け取らない。人が使う量は 1 年で約 0.3 MB の見込み。
const MAX_STORED_BYTES = 20 * 1024 * 1024;

// 記録の種類と uid の組。自分だけは、どの端末でも self。味わいは、抽出と人の uid をつなぐ。
const RECORD_PATTERN = /^(people:(self|[0-9a-f]{32})|(beans|presets|brews):[0-9a-f]{32}|tastes:[0-9a-f]{32}\.(self|[0-9a-f]{32}))$/;

// 記録 1 件の写し。data は JSON の文字のままで、中身はアプリだけが知る。null は、消したという印。
type Change = { uid: string; kind: string; editedAt: number; data: string };

// 鍵はハッシュだけを持つ。appleRefreshToken は、アカウントの削除を Apple へ伝えるための値で、Google のログインなら null。
type Login = { appleRefreshToken: string | null; keyHashes: string[] };

// 保存領域の中で、ログインを置く名前。
const LOGIN = 'login';

function isCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function parseChange(value: unknown): Change | null {
  const change = parseObject(value, ['uid', 'kind', 'editedAt', 'data']);
  if (!change || !isCount(change.editedAt) || typeof change.data !== 'object' || Array.isArray(change.data)) return null;
  const { uid, kind, editedAt } = change;
  if (typeof uid !== 'string' || typeof kind !== 'string' || !RECORD_PATTERN.test(`${kind}:${uid}`)) return null;
  const data = JSON.stringify(change.data);
  return new TextEncoder().encode(data).length > MAX_DATA_BYTES ? null : { uid, kind, editedAt, data };
}

function parseSync(text: string): { format: number; cursor: number; changes: Change[] } | null {
  const body = parseObject(parseJson(text), ['format', 'cursor', 'changes']);
  if (!body || !isCount(body.format) || !isCount(body.cursor)) return null;
  if (!Array.isArray(body.changes) || body.changes.length > MAX_CHANGES) return null;
  const changes = body.changes.map(parseChange);
  return changes.includes(null) ? null : { format: body.format, cursor: body.cursor, changes: changes as Change[] };
}

export class Account extends DurableObject {
  // 置き場は、初めてログインしたときに作る。seq は続き番号で、書くたびに最新の次になる。format は、書いたアプリの記録の形の番号。
  signIn(keyHash: string, appleRefreshToken: string | null): void {
    this.ctx.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS records (seq INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, editedAt INTEGER NOT NULL, data TEXT NOT NULL, format INTEGER NOT NULL)',
    );
    this.#save({ appleRefreshToken, keyHashes: [...(this.#load()?.keyHashes ?? []), keyHash] });
  }

  // その鍵だけを無効にする。鍵が無効なら、何もせずに false を返す。
  signOut(keyHash: string): boolean {
    const login = this.#load();
    if (!login || !this.find(keyHash)) return false;
    this.#save({ ...login, keyHashes: login.keyHashes.filter((known) => known !== keyHash) });
    return true;
  }

  // 鍵が無効なら、アカウントがないときと同じ null を返す。
  find(keyHash: string): { appleRefreshToken: string | null } | null {
    const login = this.#load();
    return login?.keyHashes.some((known) => constantTimeEqual(keyHash, known)) ? { appleRefreshToken: login.appleRefreshToken } : null;
  }

  // 記録も鍵も、置き場ごと消す。Apple を待つあいだに、ログアウトや削除で鍵が無効になっていれば 401、
  // 別のログインで Apple の値が revoked から変わっていれば 502 で、どちらも何も消さない。
  async erase(keyHash: string, revoked: string | null): Promise<Response> {
    const login = this.find(keyHash);
    if (!login) return new Response(null, { status: 401 });
    if (login.appleRefreshToken !== revoked) return new Response(null, { status: 502 });
    await this.ctx.storage.deleteAll();
    return new Response(null, { status: 204 });
  }

  // 本文と返事は大きくなるので、無料の範囲では 1 回 10 ミリ秒までの Worker の計算時間を使わず、ここで開いて作る。text は、本文が上限を超えるか、長さが分からなければ null。
  sync(keyHash: string, text: string | null): Response {
    if (!this.find(keyHash)) return new Response(null, { status: 401 });
    const body = text === null ? null : parseSync(text);
    if (!body) return new Response(null, { status: 400 });
    const { sql } = this.ctx.storage;
    // 古い format の書き込みは受け取らないので、最新の記録の format がいちばん新しい。
    const [latest = { seq: 0, format: 0 }] = sql.exec<{ seq: number; format: number }>('SELECT seq, format FROM records ORDER BY seq DESC LIMIT 1').toArray();
    if (latest.format > body.format) return new Response(null, { status: 409 });
    // 端末はログインのたびに 0 から始めるので、サーバーより先へは進まない。
    if (body.cursor > latest.seq) return new Response(null, { status: 400 });
    const news = sql.exec<Change>('SELECT uid, kind, editedAt, data FROM records WHERE seq > ? ORDER BY seq', body.cursor).toArray();
    if (news.length > 0) {
      return json({ accepted: false, cursor: latest.seq, news: news.map((change) => ({ ...change, data: JSON.parse(change.data) })) }, 200);
    }
    if (body.changes.length > 0 && sql.databaseSize > MAX_STORED_BYTES) return new Response(null, { status: 413 });
    this.ctx.storage.transactionSync(() => {
      body.changes.forEach(({ uid, kind, editedAt, data }, i) => {
        sql.exec('INSERT OR REPLACE INTO records VALUES (?, ?, ?, ?, ?, ?)', latest.seq + i + 1, uid, kind, editedAt, data, body.format);
      });
    });
    return json({ accepted: true, cursor: latest.seq + body.changes.length, news: [] }, 200);
  }

  #load(): Login | undefined {
    return this.ctx.storage.kv.get<Login>(LOGIN);
  }

  #save(login: Login): void {
    this.ctx.storage.kv.put(LOGIN, login);
  }
}
