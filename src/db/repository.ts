import { isCountryId, isProcessId, isRoastId } from '../domain/choices';
import type {
  Bean,
  BeanInput,
  Brew,
  BrewConditions,
  BrewEdit,
  Guest,
  GuestShare,
  NewBrew,
  Pour,
  Taste,
  TimerSession,
} from '../domain/types';
import { GUEST_NOTES_MAX_LENGTH } from '../domain/types';
import { assertPours } from '../logic/pours';
import { inTransaction, type Db } from './db';

type BeanRow = {
  id: number
  name: string
  roaster: string
  country: string | null
  region: string
  farm: string
  variety: string
  process: string | null
  roast: string | null
  price_jpy: number | null
  notes: string
  created_at: number
  updated_at: number
}

type BrewRow = {
  id: number
  bean_id: number | null
  started_at: number
  duration_sec: number | null
  bean_weight: number | null
  water_weight: number | null
  grind: number | null
  water_temp: number | null
  pours: string
  notes: string
  taste_strength: number | null
  taste_bias: number | null
  guests: string
}

// ロースターは任意で、空のロースターは表に NO_ROASTER（半角の空白 1 つ）で持ち、読むときに空文字に戻す。
// 表のロースターの列は空文字を拒む（CHECK (length(roaster) > 0)）ため。書き込む値は前後の空白を除くので、入力と重ならない。
const NO_ROASTER = ' ';

function toBean(row: BeanRow): Bean {
  return {
    id: row.id,
    name: row.name,
    roaster: row.roaster === NO_ROASTER ? '' : row.roaster,
    country: row.country === null ? null : choose(row.country, isCountryId),
    region: row.region,
    farm: row.farm,
    variety: row.variety,
    process: row.process === null ? null : choose(row.process, isProcessId),
    roast: row.roast === null ? null : choose(row.roast, isRoastId),
    priceJpy: row.price_jpy,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toBrew(row: BrewRow): Brew {
  return {
    id: row.id,
    beanId: row.bean_id,
    startedAt: row.started_at,
    durationSec: row.duration_sec,
    beanWeight: row.bean_weight,
    waterWeight: row.water_weight,
    grind: row.grind,
    waterTemp: row.water_temp,
    pours: JSON.parse(row.pours) as Pour[],
    notes: row.notes,
    taste:
      row.taste_strength === null || row.taste_bias === null
        ? null
        : { strength: row.taste_strength, bias: row.taste_bias },
    guests: JSON.parse(row.guests) as Guest[],
  };
}

function choose<T extends string>(value: string, guard: (v: string) => v is T): T {
  if (!guard(value)) throw new Error(`Unknown choice id: ${value}`);
  return value;
}

function assertBeanInput(input: BeanInput): void {
  if (input.name.trim() === '') throw new Error('Bean name is required');
  if (input.country !== null) choose(input.country, isCountryId);
  if (input.process !== null) choose(input.process, isProcessId);
  if (input.roast !== null) choose(input.roast, isRoastId);
  if (input.priceJpy !== null && !(Number.isInteger(input.priceJpy) && input.priceJpy >= 0)) {
    throw new Error('Bean price must be an integer of 0 or more');
  }
}

function assertDuration(seconds: number | null): void {
  if (seconds !== null && !(Number.isInteger(seconds) && seconds >= 0)) throw new Error('Brew duration must be null or an integer of 0 or more');
}

function assertConditions(c: BrewConditions): void {
  if (c.beanWeight !== null && !(c.beanWeight > 0)) throw new Error('Bean weight must be positive');
  if (c.waterWeight !== null && !(c.waterWeight > 0)) throw new Error('Water weight must be positive');
}

function assertTaste(taste: Taste): void {
  for (const value of [taste.strength, taste.bias]) {
    if (!Number.isInteger(value) || value < -1 || value > 1) {
      throw new Error('Taste values must be integers from -1 to 1');
    }
  }
}

function assertShare(share: GuestShare): void {
  if (!/^[0-9a-f]{64}$/.test(share.id)) throw new Error('Guest share id must be 64 lowercase hex digits');
  if (typeof share.key !== 'string' || share.key === '') throw new Error('Guest share key is required');
  if (!(Number.isSafeInteger(share.expiresAt) && share.expiresAt > 0)) throw new Error('Guest share expiry must be a positive integer');
}

/** 名前は空でなく重ならない。味わいは値か、入力を頼んで待っている（share がある）ときだけ null。メモは空でない上限までの文字列。 */
function assertGuests(guests: Guest[]): void {
  const names = new Set<string>();
  for (const guest of guests) {
    const name = guest.name.trim();
    if (name === '') throw new Error('Guest name is required');
    if (names.has(name)) throw new Error('Guest name is duplicated');
    names.add(name);
    if (guest.taste !== null) assertTaste(guest.taste);
    else if (guest.share === undefined) throw new Error('Guest without taste must have a share');
    if (guest.share !== undefined) assertShare(guest.share);
    if (guest.notes !== undefined && (typeof guest.notes !== 'string' || guest.notes === '' || [...guest.notes].length > GUEST_NOTES_MAX_LENGTH)) {
      throw new Error(`Guest notes must be a non-empty string of up to ${GUEST_NOTES_MAX_LENGTH} characters`);
    }
  }
}

/** 保存するゲストの形。名前の前後の空白を除き、決まった項目だけを持つ。 */
function storedGuest(guest: Guest): Guest {
  return {
    name: guest.name.trim(),
    taste: guest.taste === null ? null : { strength: guest.taste.strength, bias: guest.taste.bias },
    ...(guest.notes === undefined ? {} : { notes: guest.notes }),
    ...(guest.share === undefined ? {} : { share: { id: guest.share.id, key: guest.share.key, expiresAt: guest.share.expiresAt } }),
  };
}

function assertChanged(changes: number, what: string, id: number): void {
  if (changes !== 1) throw new Error(`${what} not found: ${id}`);
}

export function createRepository(db: Db) {
  async function getBean(id: number): Promise<Bean | null> {
    const rows = await db.all<BeanRow>('SELECT * FROM beans WHERE id = ?', [id]);
    return rows[0] ? toBean(rows[0]) : null;
  }

  async function getBrew(id: number): Promise<Brew | null> {
    const rows = await db.all<BrewRow>('SELECT * FROM brews WHERE id = ?', [id]);
    return rows[0] ? toBrew(rows[0]) : null;
  }

  async function requireBean(id: number): Promise<Bean> {
    const bean = await getBean(id);
    if (!bean) throw new Error(`Bean not found: ${id}`);
    return bean;
  }

  async function requireBrew(id: number): Promise<Brew> {
    const brew = await getBrew(id);
    if (!brew) throw new Error(`Brew not found: ${id}`);
    return brew;
  }

  /** 1 つの抽出のゲストだけを change で置き換えて保存し、保存後の抽出を返す。ほかの列には触れない。 */
  async function changeGuests(id: number, change: (guests: Guest[]) => Guest[]): Promise<Brew> {
    await inTransaction(db, async () => {
      const guests = change((await requireBrew(id)).guests).map(storedGuest);
      assertGuests(guests);
      const { changes } = await db.run('UPDATE brews SET guests = ? WHERE id = ?', [JSON.stringify(guests), id]);
      assertChanged(changes, 'Brew', id);
    });
    return requireBrew(id);
  }

  async function saveTimerSession(session: TimerSession): Promise<void> {
    await db.run(
      `INSERT INTO timer_session (id, data) VALUES (1, ?)
       ON CONFLICT(id) DO UPDATE SET data = excluded.data`,
      [JSON.stringify(session)],
    );
  }

  async function loadTimerSession(): Promise<TimerSession | null> {
    const rows = await db.all<{ data: string }>('SELECT data FROM timer_session WHERE id = 1');
    return rows[0] ? (JSON.parse(rows[0].data) as TimerSession) : null;
  }

  const beanParams = (input: BeanInput) => [
    input.name.trim(),
    input.roaster.trim() || NO_ROASTER,
    input.country,
    input.region,
    input.farm,
    input.variety,
    input.process,
    input.roast,
    input.priceJpy,
    input.notes,
  ];

  return {
    // 豆
    /** 登録の新しい順。 */
    async listBeans(): Promise<Bean[]> {
      const rows = await db.all<BeanRow>('SELECT * FROM beans ORDER BY created_at DESC, id DESC');
      return rows.map(toBean);
    },

    /** 見つからなければ null。 */
    getBean,

    async createBean(input: BeanInput): Promise<Bean> {
      assertBeanInput(input);
      const now = Date.now();
      const { lastInsertId } = await db.run(
        `INSERT INTO beans (name, roaster, country, region, farm, variety, process, roast, price_jpy, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [...beanParams(input), now, now],
      );
      return requireBean(lastInsertId);
    },

    async updateBean(id: number, input: BeanInput): Promise<Bean> {
      assertBeanInput(input);
      const { changes } = await db.run(
        `UPDATE beans SET name = ?, roaster = ?, country = ?, region = ?, farm = ?, variety = ?,
           process = ?, roast = ?, price_jpy = ?, notes = ?, updated_at = ? WHERE id = ?`,
        [...beanParams(input), Date.now(), id],
      );
      assertChanged(changes, 'Bean', id);
      return requireBean(id);
    },

    /** 豆を削除する。その豆の抽出と計測中の状態は豆なしになって残る。 */
    async deleteBean(id: number): Promise<void> {
      // 先に計測中の状態を豆なしにする。豆の削除が失敗しても、残った豆を指さないだけで済む
      await db.run(
        `UPDATE timer_session SET data = json_set(data, '$.beanId', NULL) WHERE json_extract(data, '$.beanId') = ?`,
        [id],
      );
      const { changes } = await db.run('DELETE FROM beans WHERE id = ?', [id]);
      assertChanged(changes, 'Bean', id);
    },

    // 抽出
    /** 開始の新しい順。 */
    async listBrews(): Promise<Brew[]> {
      const rows = await db.all<BrewRow>('SELECT * FROM brews ORDER BY started_at DESC, id DESC');
      return rows.map(toBrew);
    },

    /** 見つからなければ null。 */
    getBrew,

    /** 自分の味わいは未記録（null）、ゲストの味わいは空で作られる。 */
    async createBrew(input: NewBrew): Promise<Brew> {
      assertDuration(input.durationSec);
      assertConditions(input);
      assertPours(input.pours, input.waterWeight);
      const { lastInsertId } = await db.run(
        `INSERT INTO brews (bean_id, started_at, duration_sec, bean_weight, water_weight, grind, water_temp, pours, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          input.beanId,
          input.startedAt,
          input.durationSec,
          input.beanWeight,
          input.waterWeight,
          input.grind,
          input.waterTemp,
          JSON.stringify(input.pours),
          input.notes,
        ],
      );
      return requireBrew(lastInsertId);
    },

    /**
     * 豆・総抽出時間・条件・投目・メモ・自分の味わい・ゲストを 1 回で置き換える。ゲストの名前は前後の空白を除き、メモと入力を頼んだ受け渡し口は保って保存する。
     * 投目の並びは、投目か湯量が保存済みと違うときだけ検査し、時刻の規則は時刻が保存済みと違うときだけ検査する。
     * 保存済みの投目が並びの規則を満たさない記録（移した記録、前の版で作った記録）でも、触れていない数字の規則には止められず、ほかの書き換えは保存できる。
     */
    async updateBrew(id: number, edit: BrewEdit): Promise<Brew> {
      assertDuration(edit.durationSec);
      assertConditions(edit);
      const current = await requireBrew(id);
      if (JSON.stringify(current.pours) !== JSON.stringify(edit.pours) || current.waterWeight !== edit.waterWeight) {
        const times = current.pours.length !== edit.pours.length
          || edit.pours.some((pour, index) => pour.start !== current.pours[index].start || pour.end !== current.pours[index].end);
        assertPours(edit.pours, edit.waterWeight, times);
      }
      if (edit.taste !== null) assertTaste(edit.taste);
      assertGuests(edit.guests);
      const guests = edit.guests.map(storedGuest);
      const { changes } = await db.run(
        `UPDATE brews SET bean_id = ?, duration_sec = ?, bean_weight = ?, water_weight = ?, grind = ?, water_temp = ?, pours = ?, notes = ?,
           taste_strength = ?, taste_bias = ?, guests = ? WHERE id = ?`,
        [
          edit.beanId,
          edit.durationSec,
          edit.beanWeight,
          edit.waterWeight,
          edit.grind,
          edit.waterTemp,
          JSON.stringify(edit.pours),
          edit.notes,
          edit.taste?.strength ?? null,
          edit.taste?.bias ?? null,
          JSON.stringify(guests),
          id,
        ],
      );
      assertChanged(changes, 'Brew', id);
      return requireBrew(id);
    },

    async deleteBrew(id: number): Promise<void> {
      const { changes } = await db.run('DELETE FROM brews WHERE id = ?', [id]);
      assertChanged(changes, 'Brew', id);
    },

    /**
     * 名前のゲストに、味わいの入力を頼んだ受け渡し口を付けて保存する。いなければ味わいなしで末尾に足し、
     * 待っている人（受け渡し口を持つ人）なら受け渡し口を置き換える。味わいを持つ保存済みの人なら例外。ほかのゲストと列には触れない。
     */
    async shareGuest(id: number, name: string, share: GuestShare): Promise<Brew> {
      const trimmed = name.trim();
      return changeGuests(id, (guests) => {
        const found = guests.find((guest) => guest.name === trimmed);
        if (found === undefined) return [...guests, { name: trimmed, taste: null, share }];
        if (found.taste !== null) throw new Error('Guest already has a taste');
        return guests.map((guest) => (guest === found ? { ...guest, share } : guest));
      });
    },

    /**
     * 受け渡し口の id が一致するゲストに、届いた味わいとメモを入れて受け渡し口を消し、保存する。メモが空なら持たない。
     * 一致する人がいなければ例外。ほかのゲストと列には触れない。
     */
    async receiveGuest(id: number, shareId: string, taste: Taste, notes: string): Promise<Brew> {
      return changeGuests(id, (guests) => {
        const found = guests.find((guest) => guest.share?.id === shareId);
        if (found === undefined) throw new Error('Guest share not found');
        return guests.map((guest) => (guest === found ? { name: guest.name, taste, ...(notes === '' ? {} : { notes }) } : guest));
      });
    },

    /** これまでの抽出に出てきたゲストの名前。最近の抽出の順で、重なりなし。 */
    async listGuestNames(): Promise<string[]> {
      const rows = await db.all<{ guests: string }>(
        `SELECT guests FROM brews WHERE guests <> '[]' ORDER BY started_at DESC, id DESC`,
      );
      const names = rows.flatMap((row) => (JSON.parse(row.guests) as Guest[]).map((guest) => guest.name));
      return [...new Set(names)];
    },

    // 計測中の状態（常に 1 件）
    saveTimerSession,

    /** 計測中でなければ null。 */
    loadTimerSession,

    async clearTimerSession(): Promise<void> {
      await db.run('DELETE FROM timer_session');
    },

    // すべて
    /** 豆・抽出（ゲストの味わいを含む）・計測中の状態を 1 つのトランザクションで消す。版の番号と番号の採番は残す。 */
    async clearAll(): Promise<void> {
      await inTransaction(db, async () => {
        await db.run('DELETE FROM brews');
        await db.run('DELETE FROM beans');
        await db.run('DELETE FROM timer_session');
      });
    },
  };
}

export type Repository = ReturnType<typeof createRepository>
