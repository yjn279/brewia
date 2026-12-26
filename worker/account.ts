// 利用者 1 人の、記録の写しとログイン中の鍵を持つ Durable Object。アカウント名ごとに 1 つある。
// ログインの相手ごとに、入るアカウント名を書いた道しるべの置き場にも、別の名前で同じクラスを使う。
import { DurableObject } from 'cloudflare:workers';
import type { Provider } from './identity';
import type { Env } from './index';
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

// ログインの相手 1 つ。name は、利用者の番号から作った名前。
export type Partner = { provider: Provider; name: string };

// アカウントに紐付いている相手の名前。必ず 1 つ以上ある。appleRefreshToken は、Apple へ取り消しを伝えるための値で、Apple が紐付いていなければ null。
export type Linked = { links: Partial<Record<Provider, string>>; appleRefreshToken: string | null };

// 鍵はハッシュだけを持つ。
type Login = Linked & { keyHashes: string[] };

// 保存領域の中で、ログインと、道しるべの指す先を置く名前。
const LOGIN = 'login';
const DESTINATION = 'destination';

export function isCount(value: unknown): value is number {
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

const isSame = (found: Linked, seen: Linked) => JSON.stringify([found.links, found.appleRefreshToken]) === JSON.stringify([seen.links, seen.appleRefreshToken]);

const empty = (status: number) => new Response(null, { status });

// 相手ごとの道しるべ。鍵の形に合わない名前の置き場なので、鍵では引けない。
export const signpostOf = (name: string, env: Env) => env.ACCOUNTS.getByName(`link:${name}`);

export class Account extends DurableObject<Env> {
  // 紐付けを変えている途中なら、外そうとしている相手の名前。紐付ける途中なら空。変えていなければ null。
  #leaving: string[] | null = null;

  // 道しるべの処理。visit と move は、終わるまでほかの呼び出しを待たせるので、同じ相手のログインと紐付けは重ならない。

  // partner でログインする。道しるべの指すアカウントに入り、そこに紐付いていなければ、道しるべを fresh に向けてから、その名前のアカウントを作る。入ったアカウント名を返す。
  visit(partner: Partner, keyHash: string, appleRefreshToken: string | null, fresh: string): Promise<string> {
    return this.ctx.blockConcurrencyWhile(async () => {
      // 道しるべがなければ、相手の名前がそのままアカウント名になる
      const name = this.ctx.storage.kv.get<string>(DESTINATION) ?? partner.name;
      if (await this.env.ACCOUNTS.getByName(name).enter(partner, keyHash, appleRefreshToken)) return name;
      this.ctx.storage.kv.put(DESTINATION, fresh);
      await this.env.ACCOUNTS.getByName(fresh).enter(partner, keyHash, appleRefreshToken);
      return fresh;
    });
  }

  // partner の紐付けを、from のアカウントから to へ移し、from を消す。from を消せなければ、何も変えずに false を返す。
  // 途中で止まると、partner はどこにも紐付いていないままになり、次のログインで新しいアカウントに入る。
  move(partner: Partner, from: { name: string; keyHash: string; cursor: number }, to: string): Promise<boolean> {
    return this.ctx.blockConcurrencyWhile(async () => {
      const closed = await this.env.ACCOUNTS.getByName(from.name).close(from.keyHash, partner, from.cursor);
      if (!closed) return false;
      this.ctx.storage.kv.put(DESTINATION, to);
      return this.env.ACCOUNTS.getByName(to).join(partner, closed.appleRefreshToken);
    });
  }

  // 道しるべが account を指していれば、置き場ごと消す。
  async clear(account: string): Promise<void> {
    if (this.ctx.storage.kv.get<string>(DESTINATION) === account) await this.ctx.storage.deleteAll();
  }

  // ここから先は、アカウントの処理。

  // partner の鍵を足す。アカウントがなければ作る。partner が紐付いていないか、外している途中なら、何もせずに false を返す。
  // seq は続き番号で、書くたびに最新の次になる。format は、書いたアプリの記録の形の番号。
  enter({ provider, name }: Partner, keyHash: string, appleRefreshToken: string | null): boolean {
    const login = this.#load() ?? { links: { [provider]: name }, appleRefreshToken, keyHashes: [] };
    if (login.links[provider] !== name || this.#leaving?.includes(name)) return false;
    this.ctx.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS records (seq INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, editedAt INTEGER NOT NULL, data TEXT NOT NULL, format INTEGER NOT NULL)',
    );
    this.#save({ ...login, appleRefreshToken: appleRefreshToken ?? login.appleRefreshToken, keyHashes: [...login.keyHashes, keyHash] });
    return true;
  }

  // その鍵だけを無効にする。鍵が無効なら、何もせずに false を返す。
  signOut(keyHash: string): boolean {
    const login = this.#load();
    if (!login || !this.read(keyHash)) return false;
    this.#save({ ...login, keyHashes: login.keyHashes.filter((known) => known !== keyHash) });
    return true;
  }

  // 紐付いている相手を返す。鍵が無効なら、アカウントがないときと同じ null を返す。
  read(keyHash: string): Linked | null {
    const login = this.#load();
    return login?.keyHashes.some((known) => constantTimeEqual(keyHash, known)) ? { links: login.links, appleRefreshToken: login.appleRefreshToken } : null;
  }

  // other のアカウントの相手 partner を、ここに紐付け、other を消す。端末は先に、other の記録を cursor まで受け取り、ここへ送り終えている。
  // 終わるまで、ここが消されることも、ほかの紐付けが始まることもない。
  async link(keyHash: string, partner: Partner, other: { name: string; keyHash: string; cursor: number }): Promise<Response> {
    const linked = this.read(keyHash);
    if (!linked) return empty(401);
    if (this.#leaving || partner.provider in linked.links) return empty(409);
    this.#leaving = [];
    try {
      return empty(await signpostOf(partner.name, this.env).move(partner, other, this.ctx.id.name) ? 204 : 409);
    } finally {
      this.#leaving = null;
    }
  }

  // 記録も鍵も、置き場ごと消し、持っていた値を返す。partner だけが紐付いていて、cursor より新しい記録がないときに限る。ほかは、何も消さずに null を返す。
  async close(keyHash: string, partner: Partner, cursor: number): Promise<Linked | null> {
    const linked = this.read(keyHash);
    if (!linked || this.#leaving || Object.values(linked.links).join() !== partner.name || cursor !== this.#latest().seq) return null;
    await this.ctx.storage.deleteAll();
    return linked;
  }

  // partner を紐付ける。アカウントがなければ false を返す。
  join({ provider, name }: Partner, appleRefreshToken: string | null): boolean {
    const login = this.#load();
    if (!login) return false;
    this.#save({ ...login, links: { ...login.links, [provider]: name }, appleRefreshToken: login.appleRefreshToken ?? appleRefreshToken });
    return true;
  }

  // names の相手を外し、送られた鍵のほかを無効にする。すべての相手なら、置き場ごと消す。
  // read で seen を見てからのあいだに、鍵が無効になっていれば 401、紐付けか Apple の値が変わっているか、変えている途中なら 502 で、どちらも何も変えない。
  // 道しるべを先に消すので、途中で止まっても、同じ鍵でもう一度行えば終わる。
  async remove(keyHash: string, seen: Linked, names: string[]): Promise<Response> {
    const found = this.read(keyHash);
    if (!found) return empty(401);
    if (this.#leaving || !isSame(found, seen)) return empty(502);
    this.#leaving = names;
    try {
      for (const name of names) await signpostOf(name, this.env).clear(this.ctx.id.name);
      const { appleRefreshToken, keyHashes } = this.#load()!;
      const left = Object.entries(found.links).filter(([, name]) => !names.includes(name));
      if (left.length === 0) await this.ctx.storage.deleteAll();
      else {
        const links: Linked['links'] = Object.fromEntries(left);
        this.#save({ links, appleRefreshToken: links.apple ? appleRefreshToken : null, keyHashes: keyHashes.filter((known) => known === keyHash) });
      }
      return empty(204);
    } finally {
      this.#leaving = null;
    }
  }

  // 本文と返事は大きくなるので、無料の範囲では 1 回 10 ミリ秒までの Worker の計算時間を使わず、ここで開いて作る。text は、本文が上限を超えるか、長さが分からなければ null。
  sync(keyHash: string, text: string | null): Response {
    const linked = this.read(keyHash);
    if (!linked) return empty(401);
    const links = Object.keys(linked.links);
    const body = text === null ? null : parseSync(text);
    if (!body) return empty(400);
    const { sql } = this.ctx.storage;
    const latest = this.#latest();
    if (latest.format > body.format) return empty(409);
    // 端末はログインのたびに 0 から始めるので、サーバーより先へは進まない。
    if (body.cursor > latest.seq) return empty(400);
    const news = sql.exec<Change>('SELECT uid, kind, editedAt, data FROM records WHERE seq > ? ORDER BY seq', body.cursor).toArray();
    if (news.length > 0) {
      return json({ accepted: false, cursor: latest.seq, news: news.map((change) => ({ ...change, data: JSON.parse(change.data) })), links }, 200);
    }
    if (body.changes.length > 0 && sql.databaseSize > MAX_STORED_BYTES) return empty(413);
    this.ctx.storage.transactionSync(() => {
      body.changes.forEach(({ uid, kind, editedAt, data }, i) => {
        sql.exec('INSERT OR REPLACE INTO records VALUES (?, ?, ?, ?, ?, ?)', latest.seq + i + 1, uid, kind, editedAt, data, body.format);
      });
    });
    return json({ accepted: true, cursor: latest.seq + body.changes.length, news: [], links }, 200);
  }

  // 古い format の書き込みは受け取らないので、最新の記録の format がいちばん新しい。
  #latest(): { seq: number; format: number } {
    const [latest = { seq: 0, format: 0 }] = this.ctx.storage.sql.exec<{ seq: number; format: number }>('SELECT seq, format FROM records ORDER BY seq DESC LIMIT 1').toArray();
    return latest;
  }

  // links のない値では、アカウント名のもとになった相手だけが紐付いている。
  #load(): Login | undefined {
    const login = this.ctx.storage.kv.get<Omit<Login, 'links'> & Partial<Login>>(LOGIN);
    return login && { links: { [login.appleRefreshToken === null ? 'google' : 'apple']: this.ctx.id.name }, ...login };
  }

  #save(login: Login): void {
    this.ctx.storage.kv.put(LOGIN, login);
  }
}
