import { isCountryId, isProcessId, isRoastId } from '../domain/choices';
import type {
  Bean,
  BeanInput,
  Brew,
  BrewEdit,
  NewBrew,
  Taste,
  TimerSession,
} from '../domain/types';
import type { Db } from './db';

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
  bean_id: number
  started_at: number
  duration_sec: number
  bean_weight: number
  water_weight: number
  grind: number | null
  water_temp: number | null
  pours: string
  laps: string
  notes: string
  taste_strength: number | null
  taste_bias: number | null
}

function toBean(row: BeanRow): Bean {
  return {
    id: row.id,
    name: row.name,
    roaster: row.roaster,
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
    pours: JSON.parse(row.pours),
    laps: JSON.parse(row.laps),
    notes: row.notes,
    taste:
      row.taste_strength === null || row.taste_bias === null
        ? null
        : { strength: row.taste_strength, bias: row.taste_bias },
  };
}

function choose<T extends string>(value: string, guard: (v: string) => v is T): T {
  if (!guard(value)) throw new Error(`Unknown choice id: ${value}`);
  return value;
}

function assertBeanInput(input: BeanInput): void {
  if (input.name.trim() === '') throw new Error('Bean name is required');
  if (input.roaster.trim() === '') throw new Error('Bean roaster is required');
  if (input.country !== null) choose(input.country, isCountryId);
  if (input.process !== null) choose(input.process, isProcessId);
  if (input.roast !== null) choose(input.roast, isRoastId);
  if (input.priceJpy !== null && !(Number.isInteger(input.priceJpy) && input.priceJpy >= 0)) {
    throw new Error('Bean price must be an integer of 0 or more');
  }
}

function assertConditions(c: BrewEdit | NewBrew): void {
  if (!(c.beanWeight > 0)) throw new Error('Bean weight must be positive');
  if (!(c.waterWeight > 0)) throw new Error('Water weight must be positive');
}

function assertTaste(taste: Taste): void {
  for (const value of [taste.strength, taste.bias]) {
    if (!Number.isInteger(value) || value < -1 || value > 1) {
      throw new Error('Taste values must be integers from -1 to 1');
    }
  }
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

  const beanParams = (input: BeanInput) => [
    input.name.trim(),
    input.roaster.trim(),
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

    /** 豆と、その豆の抽出をすべて削除する。 */
    async deleteBean(id: number): Promise<void> {
      const { changes } = await db.run('DELETE FROM beans WHERE id = ?', [id]);
      assertChanged(changes, 'Bean', id);
    },

    // 抽出
    /** 開始の新しい順。 */
    async listBrews(): Promise<Brew[]> {
      const rows = await db.all<BrewRow>('SELECT * FROM brews ORDER BY started_at DESC, id DESC');
      return rows.map(toBrew);
    },

    /** 指定した豆の抽出。開始の新しい順。 */
    async listBrewsByBean(beanId: number): Promise<Brew[]> {
      const rows = await db.all<BrewRow>(
        'SELECT * FROM brews WHERE bean_id = ? ORDER BY started_at DESC, id DESC',
        [beanId],
      );
      return rows.map(toBrew);
    },

    /** 見つからなければ null。 */
    getBrew,

    /** 味わいは未記録（null）で作られる。 */
    async createBrew(input: NewBrew): Promise<Brew> {
      assertConditions(input);
      const { lastInsertId } = await db.run(
        `INSERT INTO brews (bean_id, started_at, duration_sec, bean_weight, water_weight, grind, water_temp, pours, laps, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          input.beanId,
          input.startedAt,
          input.durationSec,
          input.beanWeight,
          input.waterWeight,
          input.grind,
          input.waterTemp,
          JSON.stringify(input.pours),
          JSON.stringify(input.laps),
          input.notes,
        ],
      );
      return requireBrew(lastInsertId);
    },

    /** 条件とメモを置き換える。 */
    async updateBrew(id: number, edit: BrewEdit): Promise<Brew> {
      assertConditions(edit);
      const { changes } = await db.run(
        `UPDATE brews SET bean_weight = ?, water_weight = ?, grind = ?, water_temp = ?, pours = ?, notes = ? WHERE id = ?`,
        [
          edit.beanWeight,
          edit.waterWeight,
          edit.grind,
          edit.waterTemp,
          JSON.stringify(edit.pours),
          edit.notes,
          id,
        ],
      );
      assertChanged(changes, 'Brew', id);
      return requireBrew(id);
    },

    /** 味わいを記録（上書き）する。2 軸は同時に保存される。 */
    async setBrewTaste(id: number, taste: Taste): Promise<Brew> {
      assertTaste(taste);
      const { changes } = await db.run(
        'UPDATE brews SET taste_strength = ?, taste_bias = ? WHERE id = ?',
        [taste.strength, taste.bias, id],
      );
      assertChanged(changes, 'Brew', id);
      return requireBrew(id);
    },

    /** 味わいを消して未記録に戻す。 */
    async clearBrewTaste(id: number): Promise<Brew> {
      const { changes } = await db.run(
        'UPDATE brews SET taste_strength = NULL, taste_bias = NULL WHERE id = ?',
        [id],
      );
      assertChanged(changes, 'Brew', id);
      return requireBrew(id);
    },

    async deleteBrew(id: number): Promise<void> {
      const { changes } = await db.run('DELETE FROM brews WHERE id = ?', [id]);
      assertChanged(changes, 'Brew', id);
    },

    // 計測中の状態（常に 1 件）
    async saveTimerSession(session: TimerSession): Promise<void> {
      await db.run(
        `INSERT INTO timer_session (id, data) VALUES (1, ?)
         ON CONFLICT(id) DO UPDATE SET data = excluded.data`,
        [JSON.stringify(session)],
      );
    },

    /** 計測中でなければ null。 */
    async loadTimerSession(): Promise<TimerSession | null> {
      const rows = await db.all<{ data: string }>('SELECT data FROM timer_session WHERE id = 1');
      return rows[0] ? (JSON.parse(rows[0].data) as TimerSession) : null;
    },

    async clearTimerSession(): Promise<void> {
      await db.run('DELETE FROM timer_session');
    },
  };
}

export type Repository = ReturnType<typeof createRepository>
