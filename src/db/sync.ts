import { availableName, isNameTaken, personLabel, SELF_ID } from '../domain/people';
import { inTransaction, type Db, type SqlParam } from './db';
import { createRepository } from './repository';
import { FIRST_PRESET_UID, SELF_UID, SIGN_OUT, SYNCED, UNTOUCHED, UNTOUCHED_DELETED } from './schema';

type Kind = keyof typeof SYNCED;
type Data = Record<string, SqlParam>;

/** 記録 1 件の写し。data は中身で、消した記録では null。ほかの記録を指すところは、相手の uid で持つ。 */
export type Change = { uid: string; kind: Kind; editedAt: number; data: Data | null };
type Written = Change & { data: Data };

/** サーバーへ送る内容。cursor は受け取り終えた続き番号、format は data の形の版。 */
export type SyncRequest = { format: number; cursor: number; changes: Change[] };

/** サーバーの返事。accepted が false なら、changes は受け取られず、端末がまだ受け取っていない記録が news に入る。cursor は、サーバーの最新の続き番号。links は、アカウントに紐付いている相手で、必ず 1 つ以上ある。 */
export type SyncResponse = { accepted: boolean; cursor: number; news: Change[]; links: Provider[] };

/** 1 回の通信。失敗したら例外にする。 */
export type Send = (request: SyncRequest) => Promise<SyncResponse>;

/** ログインの相手。 */
export type Provider = 'apple' | 'google';

/** ログイン中の同期のようす。links は、アカウントに紐付いている相手で、必ず 1 つ以上ある。unsent はまだ送っていない件数で、1 つの抽出は、その味わいと合わせて 1 件。syncedAt は最後に同期を終えた時刻で、まだなければ null。beans・brews・presets は、サーバーにある件数。 */
export type SyncStatus = { links: Provider[]; unsent: number; syncedAt: number | null; beans: number; brews: number; presets: number };

// data の形の版。記録に入る選択肢（生産国など）を足したら上げる。前の版のアプリは、知らない選択肢の入った豆を読むと一覧を出せないので、受け取る前にサーバーが断る。
const FORMAT = 2;
/** 何も送らずに、サーバーの全件を受け取る求め。 */
export const EVERYTHING: SyncRequest = { format: FORMAT, cursor: 0, changes: [] };
// 1 回に送る量の上限。
const MAX_CHANGES = 200;
const MAX_BYTES = 1_000_000;

const KINDS = Object.keys(SYNCED) as Kind[];

/** まだ送っていない記録の条件。サーバーにない記録を消したことは、送らなくてよい。 */
const UNSENT = 'record.sent = 0 AND (record.on_server = 1 OR record.deleted = 0)';

/** 味わいの uid「<抽出の uid>.<人の uid>」を分ける。抽出の uid は 32 文字。 */
const tasteOwners = (uid: string) => [uid.slice(0, 32), uid.slice(33)];

/** まだ送っていない記録と、その中身を読む SQL。 */
const unsentSql = (kind: Kind) => `
  SELECT record.uid, record.edited_at, record.deleted, ${SYNCED[kind].map((column) => (
    column === 'bean_id' ? `(SELECT uid FROM sync_records WHERE kind = 'beans' AND row_id = item.bean_id) AS bean` : `item.${column}`
  )).join(', ')}
  FROM sync_records AS record
  ${kind === 'tastes' ? `
    LEFT JOIN sync_records AS brew ON brew.uid = substr(record.uid, 1, 32)
    LEFT JOIN sync_records AS person ON person.uid = substr(record.uid, 34)
    LEFT JOIN tastes AS item ON item.brew_id = brew.row_id AND item.person_id = person.row_id
  ` : `LEFT JOIN ${kind} AS item ON item.id = record.row_id`}
  WHERE record.kind = '${kind}' AND ${UNSENT} LIMIT ?`;

/** 同期のデータベース側。送る記録をそろえ、届いた記録を取り込む。通信はしない。 */
export function createSync(db: Db) {
  const { deletePerson, deleteBean, deletePreset, deleteBrew } = createRepository(db);
  const deleteRow = { people: deletePerson, beans: deleteBean, presets: deletePreset, brews: deleteBrew };

  async function readState(): Promise<{ cursor: number | null; unsent: number }> {
    const [state] = await db.all<{ cursor: number | null; unsent: number }>(
      `SELECT cursor, (SELECT COUNT(*) FROM sync_records AS record WHERE ${UNSENT}) AS unsent FROM sync_state`,
    );
    return state;
  }

  /** 端末の中の番号。消した記録は null。 */
  async function rowOf(uid: string): Promise<number | null> {
    const rows = await db.all<{ row_id: number }>('SELECT row_id FROM sync_records WHERE uid = ? AND deleted = 0', [uid]);
    return rows[0]?.row_id ?? null;
  }

  /**
   * 届いた記録を取り込むか。この端末に、まだ送っていない直しがなければ取り込む。あれば、消した方を、どちらも消していなければ直した時刻の新しい方を残す。
   * 味わいだけは、未記録に戻したあとでも選び直せるので、消したことも時刻で比べる。抽出か人が消えていれば、もう選び直せないので、消したほうに合わせる。
   * 最初のプリセットは、入れたまま触れずに消した端末があっても、別の端末で直した内容を残す。
   */
  async function wins({ uid, kind, editedAt, data }: Change): Promise<boolean> {
    const [mine] = await db.all<{ edited_at: number; sent: number; deleted: number }>('SELECT edited_at, sent, deleted FROM sync_records WHERE uid = ?', [uid]);
    if (!mine) return true;
    await db.run('UPDATE sync_records SET on_server = 1 WHERE uid = ?', [uid]);
    if (mine.sent === 1) return true;
    const [brew, person] = tasteOwners(uid);
    if (kind === 'tastes' && await rowOf(brew) !== null && await rowOf(person) !== null) return mine.edited_at <= editedAt;
    if (data === null) return mine.deleted === 1 || editedAt !== UNTOUCHED_DELETED || mine.edited_at <= editedAt;
    return mine.deleted === 1 ? mine.edited_at === UNTOUCHED_DELETED && editedAt > UNTOUCHED_DELETED : mine.edited_at <= editedAt;
  }

  /** 控えを届いた記録に合わせ、取り込みでトリガーが付けた「まだ送っていない」の印を外す。 */
  async function settle({ uid, editedAt }: Change): Promise<void> {
    await db.run('UPDATE sync_records SET edited_at = ?, sent = 1, on_server = 1 WHERE uid = ?', [editedAt, uid]);
  }

  async function remove(change: Change): Promise<void> {
    const { uid, kind } = change;
    if (kind === 'tastes') {
      const [brew, person] = tasteOwners(uid);
      await db.run('DELETE FROM tastes WHERE brew_id = ? AND person_id = ?', [await rowOf(brew), await rowOf(person)]);
    } else {
      const row = await rowOf(uid);
      if (row !== null) await deleteRow[kind](row);
    }
    await settle(change);
  }

  async function write(change: Written): Promise<void> {
    const { uid, kind, data } = change;
    const columns = SYNCED[kind];
    const values: SqlParam[] = [];
    for (const column of columns) values.push(column !== 'bean_id' ? data[column] : data.bean === null ? null : await rowOf(data.bean as string));
    const row = await rowOf(uid);
    if (row === null) {
      // 触れずに消した最初のプリセットが、ほかの端末で直した内容で戻るときは、消した印を外す
      await db.run('DELETE FROM sync_records WHERE uid = ?', [uid]);
      const { lastInsertId } = await db.run(`INSERT INTO ${kind} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, values);
      await db.run('UPDATE sync_records SET uid = ? WHERE kind = ? AND row_id = ?', [uid, kind, lastInsertId]);
    } else await db.run(`UPDATE ${kind} SET ${columns.map((column) => `${column} = ?`).join(', ')} WHERE id = ?`, [...values, row]);
    await settle(change);
  }

  /**
   * プリセットを書く。生産国を消す操作はないので、生産国のない写し（列を持たない、前の版のアプリが書いた写しを含む）が届いても、いまある値を残す。
   * 残した値は、サーバーの写しにも入るように、次に送る。
   */
  async function writePreset(change: Written): Promise<void> {
    const { uid, data } = change;
    const [mine] = await db.all<{ country: string | null }>('SELECT country FROM presets WHERE id = ?', [await rowOf(uid)]);
    const country = data.country ?? mine?.country ?? null;
    await write({ ...change, data: { ...data, country } });
    if (country !== (data.country ?? null)) await db.run('UPDATE sync_records SET sent = 0 WHERE uid = ?', [uid]);
  }

  /** 抽出か人が消えていれば、味わいも消えたことにして、次に送る。 */
  async function writeTaste(change: Written): Promise<void> {
    const { uid, editedAt, data } = change;
    const [brew, person] = tasteOwners(uid);
    const [brewId, personId] = [await rowOf(brew), await rowOf(person)];
    if (brewId === null || personId === null) {
      await db.run(`INSERT OR REPLACE INTO sync_records (uid, kind, edited_at, on_server, deleted) VALUES (?, 'tastes', ?, 1, 1)`, [uid, editedAt + 1]);
      return;
    }
    await db.run(
      `INSERT INTO tastes (brew_id, person_id, strength, bias, notes) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (brew_id, person_id) DO UPDATE SET strength = excluded.strength, bias = excluded.bias, notes = excluded.notes`,
      [brewId, personId, data.strength, data.bias, data.notes],
    );
    await settle(change);
  }

  /**
   * 人かプリセットを取り込む。この端末に同じ名前の別の記録があるとき、まだサーバーにない人なら、届いた人と同じ人とみなして 1 人にまとめる。
   * ほかは両方を残し、もとからあった方の名前の後ろに番号を付ける。自分の名前は変えず、届いた方に番号を付ける。
   */
  async function writeNamed(kind: 'people' | 'presets', changes: readonly Written[]): Promise<void> {
    const listOthers = async (uid: string) => (await db.all<{ uid: string; name: string; on_server: number }>(
      `SELECT record.uid, record.on_server, item.name FROM ${kind} AS item JOIN sync_records AS record ON record.kind = '${kind}' AND record.row_id = item.id`,
    )).filter((other) => other.uid !== uid);
    const rename = async (uid: string, name: string) => db.run(`UPDATE ${kind} SET name = ? WHERE id = ?`, [name, await rowOf(uid)]);
    // 番号を付ける記録の uid と、もとの名前。付けるまでは、どの名前とも重ならないように、空白で始まる名前にしておく
    const waiting = new Map<string, string>();
    for (const change of changes) {
      const { uid, data } = change;
      const name = data.name as string;
      waiting.delete(uid);
      const same = (await listOthers(uid)).find((other) => personLabel(other) === personLabel({ name }));
      if (same?.uid === SELF_UID) {
        waiting.set(uid, name);
        await write({ ...change, data: { ...data, name: ` ${uid}` } });
        continue;
      }
      if (same && kind === 'people' && same.on_server === 0 && (await rowOf(uid)) === null) {
        await db.run('UPDATE sync_records SET uid = ? WHERE uid = ?', [uid, same.uid]);
        await db.run(`UPDATE sync_records SET uid = substr(uid, 1, 33) || ? WHERE kind = 'tastes' AND substr(uid, 34) = ?`, [uid, same.uid]);
      } else if (same) {
        waiting.set(same.uid, same.name);
        await rename(same.uid, ` ${same.uid}`);
      }
      await (kind === 'presets' ? writePreset(change) : write(change));
    }
    for (const [uid, name] of waiting) {
      const others = await listOthers(uid);
      await rename(uid, availableName(name, (candidate) => isNameTaken(others, candidate)));
    }
  }

  /** 届いた記録を取り込む。指される種類から順に、消した記録、残っている記録の順に行う。 */
  async function apply(news: readonly Change[]): Promise<void> {
    for (const kind of KINDS) {
      const written: Written[] = [];
      for (const change of news) {
        if (change.kind !== kind || !(await wins(change))) continue;
        if (change.data === null) await remove(change);
        else written.push(change as Written);
      }
      if (kind === 'people' || kind === 'presets') await writeNamed(kind, written);
      else for (const change of written) await (kind === 'tastes' ? writeTaste(change) : write(change));
    }
  }

  /**
   * 初めて届いた記録 news を取り込む前に、触れていない最初のプリセットを取り除く。すでに記録のあるアカウントへ、使わないものを足さないためである。
   * この端末に豆か抽出があるか、もうサーバーにあるか、news に最初のプリセット（消したものを含む）があれば、何もしない。
   * 消したことがほかの端末に届くと、そこで使っている最初のプリセットまで消えるので、控えの行も残さない。
   */
  async function dropFirstPreset(news: readonly Change[]): Promise<void> {
    if (news.some(({ uid }) => uid === FIRST_PRESET_UID)) return;
    if (!news.some(({ kind, data }) => (kind === 'beans' || kind === 'brews') && data !== null)) return;
    if ((await db.all('SELECT id FROM beans UNION ALL SELECT id FROM brews LIMIT 1')).length > 0) return;
    const [untouched] = await db.all<{ row_id: number }>('SELECT row_id FROM sync_records WHERE uid = ? AND edited_at = ? AND deleted = 0 AND on_server = 0', [FIRST_PRESET_UID, UNTOUCHED]);
    if (!untouched) return;
    await deletePreset(untouched.row_id);
    await db.run('DELETE FROM sync_records WHERE uid = ?', [FIRST_PRESET_UID]);
  }

  /**
   * 端末の全件を送り、サーバーの全件を受け取るところからやり直す。
   * 空の自分の名前は、入れた直後のものと見分けられないので、どの時刻に直したものより古いとみなし、名前のある方を残す。
   */
  async function restart(): Promise<void> {
    await db.run('UPDATE sync_records SET sent = 0, on_server = 0');
    await db.run(`UPDATE sync_records SET edited_at = 0 WHERE uid = ? AND (SELECT name FROM people WHERE id = ?) = ''`, [SELF_UID, SELF_ID]);
    await db.run('UPDATE sync_state SET cursor = 0, synced_at = NULL');
  }

  return {
    /** provider でログインしたときに呼ぶ。 */
    async start(provider: Provider): Promise<void> {
      await inTransaction(db, async () => {
        await restart();
        await db.run('UPDATE sync_state SET provider = ?', [provider]);
      });
    },

    /**
     * ログインしたまま、別のアカウントの全件 news を取り込む。重なりは、そのアカウントへログインしたときと同じに解決し、続けて、いまのアカウントとの同期を初めからやり直す。
     * そのアカウントで消したという印は、いまのアカウントで使い続けている記録を消さないように、取り込まない。
     */
    async absorb(news: readonly Change[]): Promise<void> {
      await inTransaction(db, async () => {
        if ((await readState()).cursor === null) throw new Error('ログインしていません。');
        await dropFirstPreset(news);
        await restart();
        await apply(news.filter(({ data }) => data !== null));
        await restart();
      });
    },

    /** ログアウトしたときに呼ぶ。記録は残る。 */
    async stop(): Promise<void> {
      await db.run(SIGN_OUT);
    },

    /** 同期のようす。ログインしていなければ null。 */
    async status(): Promise<SyncStatus | null> {
      const [{ cursor, providers, ...status }] = await db.all<Omit<SyncStatus, 'links'> & { cursor: number | null; providers: string }>(`
        SELECT cursor, provider AS providers, synced_at AS syncedAt,
          (SELECT COUNT(DISTINCT CASE kind WHEN 'tastes' THEN substr(uid, 1, 32) ELSE uid END) FROM sync_records AS record WHERE ${UNSENT}) AS unsent,
          ${['beans', 'brews', 'presets'].map((kind) => `(SELECT COUNT(*) FROM sync_records WHERE kind = '${kind}' AND on_server = 1 AND (deleted = 0 OR sent = 0)) AS ${kind}`).join(', ')}
        FROM sync_state`);
      return cursor === null ? null : { ...status, links: providers.split(',') as Provider[] };
    },

    /** 次に送る内容。上限までを、指される種類から順に入れる。ログインしていなければ null。 */
    async nextRequest(): Promise<SyncRequest | null> {
      const { cursor } = await readState();
      if (cursor === null) return null;
      const request: SyncRequest = { format: FORMAT, cursor, changes: [] };
      let bytes = JSON.stringify(request).length;
      for (const kind of KINDS) {
        const rows = await db.all<{ uid: string; edited_at: number; deleted: number } & Data>(unsentSql(kind), [MAX_CHANGES - request.changes.length]);
        for (const { uid, edited_at: editedAt, deleted, ...data } of rows) {
          const change: Change = { uid, kind, editedAt, data: deleted === 1 ? null : data };
          bytes += new TextEncoder().encode(`${JSON.stringify(change)},`).length;
          if (bytes > MAX_BYTES && request.changes.length > 0) return request;
          request.changes.push(change);
        }
      }
      return request;
    },

    /**
     * サーバーの返事を、1 つのトランザクションで取り込む。送るものも受け取るものもなくなれば true。
     * 送ったあとに直した記録は、まだ送っていないままにする。待つ間にログアウトしていれば、返事を捨てて終わる。
     */
    async receive(request: SyncRequest, { accepted, cursor, news, links }: SyncResponse): Promise<boolean> {
      // 進まない返事を取り込むと、同じやり取りが終わらない
      if (cursor < request.cursor + (accepted ? request.changes.length : 1)) throw new Error(`Sync cursor went from ${request.cursor} to ${cursor}`);
      let finished = true;
      await inTransaction(db, async () => {
        if ((await readState()).cursor !== request.cursor) return;
        if (accepted) {
          for (const { uid, editedAt } of request.changes) await db.run('UPDATE sync_records SET on_server = 1, sent = (edited_at = ?) WHERE uid = ?', [editedAt, uid]);
        } else {
          await dropFirstPreset(news);
          await apply(news);
        }
        await db.run('UPDATE sync_state SET cursor = ?, provider = ?', [cursor, links.join(',')]);
        finished = (await readState()).unsent === 0;
        if (finished) await db.run('UPDATE sync_state SET synced_at = ?', [Date.now()]);
      });
      return finished;
    },
  };
}

export type Sync = ReturnType<typeof createSync>;

/**
 * 同期 1 回ぶん。送って返事を取り込むことを、送るものも受け取るものもなくなるまで繰り返す。ログインしていなければ何もしない。
 * 通信が失敗したらその例外を投げ、送れていない記録は、まだ送っていないまま残る。
 * step は、データベースの操作を、ほかの操作と混ざらないように 1 つずつ順に行う入り口。通信を待つ間は、ほかの操作が進む。
 */
export async function runSync(step: <T>(work: (sync: Sync) => Promise<T>) => Promise<T>, send: Send): Promise<void> {
  for (;;) {
    const request = await step((sync) => sync.nextRequest());
    if (request === null) return;
    const response = await send(request);
    if (await step((sync) => sync.receive(request, response))) return;
  }
}
