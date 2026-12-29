import { isCountryId, isProcessId, isRoastId } from '../domain/choices';
import {
  ANSWER_NOTES_MAX_LENGTH,
  type Bean,
  type BeanInput,
  type Brew,
  type BrewConditions,
  type BrewEdit,
  type Invite,
  type InviteAnswer,
  type NewBrew,
  type Person,
  type PersonTaste,
  type Pour,
  type Preset,
  type PresetInput,
  type Taste,
  type TimerSession,
} from '../domain/types';
import { availableName, isNameTaken, personLabel, SELF_ID } from '../domain/people';
import { assertPours } from '../logic/pours';
import { inTransaction, type Db } from './db';
import { FIRST_PRESET_UID, UNTOUCHED, UNTOUCHED_DELETED } from './schema';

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
}

type PresetRow = Pick<BrewRow, 'id' | 'bean_weight' | 'water_weight' | 'grind' | 'water_temp' | 'pours'> & { name: string; country: string | null; selected: number }

type PersonRow = { id: number; name: string }

type CountRow = { person_id: number; strength: number; bias: number; count: number }

type TasteRow = { brew_id: number; person_id: number; strength: number; bias: number; notes: string }

type InviteRow = { id: string; brew_id: number; person_id: number; url: string; key: string; expires_at: number; received_at: number }

// ロースターは任意で、空のロースターは表に NO_ROASTER（半角の空白 1 つ）で持ち、読むときに空文字に戻す。
// 表のロースターの列は空文字を拒む（CHECK (length(roaster) > 0)）ため。書き込む値は前後の空白を除くので、入力と重ならない。
const NO_ROASTER = ' ';

/** 初めての人に用意するプリセット。どの端末でも同じ中身にする。 */
export const FIRST_PRESET: PresetInput = {
  name: 'はじめの一杯', country: null, beanWeight: 10, waterWeight: 160, grind: null, waterTemp: 90,
  pours: [{ start: 0, end: 10, water: 30 }, { start: 40, end: 50, water: 60 }, { start: 70, end: 100, water: 160 }],
};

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

const toPersonTaste = (row: TasteRow): PersonTaste => ({
  personId: row.person_id, taste: { strength: row.strength, bias: row.bias }, notes: row.notes,
});

const toInvite = (row: InviteRow): Invite => ({
  personId: row.person_id, id: row.id, url: row.url, key: row.key, expiresAt: row.expires_at, receivedAt: row.received_at,
});

/** 行を、抽出の番号ごとに、並びを保って分ける。 */
function byBrew<Row extends { brew_id: number }>(rows: readonly Row[]): Map<number, Row[]> {
  const groups = new Map<number, Row[]>();
  for (const row of rows) {
    const group = groups.get(row.brew_id);
    if (group) group.push(row);
    else groups.set(row.brew_id, [row]);
  }
  return groups;
}

function toBrew(row: BrewRow, tastes: readonly TasteRow[], invites: readonly InviteRow[]): Brew {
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
    tastes: tastes.map(toPersonTaste),
    invites: invites.map(toInvite),
  };
}

const toPreset = (row: PresetRow): Preset => ({
  id: row.id, name: row.name, country: row.country === null ? null : choose(row.country, isCountryId),
  beanWeight: row.bean_weight, waterWeight: row.water_weight, grind: row.grind, waterTemp: row.water_temp, pours: JSON.parse(row.pours) as Pour[], selected: row.selected === 1,
});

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

function assertInvite(invite: Invite): void {
  if (!/^[0-9a-f]{64}$/.test(invite.id)) throw new Error('Invite id must be 64 lowercase hex digits');
  if (invite.url === '') throw new Error('Invite url is required');
  if (invite.key === '') throw new Error('Invite key is required');
  if (!(Number.isSafeInteger(invite.expiresAt) && invite.expiresAt > 0)) throw new Error('Invite expiry must be a positive integer');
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
    if (!rows[0]) return null;
    const tastes = await db.all<TasteRow>('SELECT * FROM tastes WHERE brew_id = ? ORDER BY rowid', [id]);
    return toBrew(rows[0], tastes, await db.all<InviteRow>('SELECT * FROM invites WHERE brew_id = ? ORDER BY rowid', [id]));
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

  /** 画面に出る名前が、id のほかの人と同じなら例外。 */
  async function assertNameFree(name: string, id: number | null): Promise<void> {
    const others = await db.all<PersonRow>('SELECT * FROM people WHERE id IS NOT ?', [id]);
    if (isNameTaken(others, personLabel({ name: name.trim() }))) throw new Error('Person name is taken');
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

  const presetParams = (input: PresetInput) => {
    if (input.country !== null) choose(input.country, isCountryId);
    assertConditions(input);
    assertPours(input.pours, input.waterWeight);
    return [input.name.trim(), input.country, input.beanWeight, input.waterWeight, input.grind, input.waterTemp, JSON.stringify(input.pours)];
  };

  /** プリセットを足し、その番号を返す。 */
  async function insertPreset(input: PresetInput, createdAt: number): Promise<number> {
    const { lastInsertId } = await db.run('INSERT INTO presets (name, country, bean_weight, water_weight, grind, water_temp, pours, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [...presetParams(input), createdAt]);
    return lastInsertId;
  }

  /** 選ぶプリセットを替える。null なら、どれも選ばない。トランザクションの中で呼ぶ。 */
  async function changeSelected(id: number | null): Promise<void> {
    await db.run('UPDATE presets SET selected = 0 WHERE selected = 1');
    if (id === null) return;
    const { changes } = await db.run('UPDATE presets SET selected = 1 WHERE id = ?', [id]);
    assertChanged(changes, 'Preset', id);
  }

  return {
    // 豆
    /** 最後に淹れた時刻と登録した時刻の、新しいほうを比べて新しい順。 */
    async listBeans(): Promise<Bean[]> {
      const rows = await db.all<BeanRow>(`
        SELECT beans.* FROM beans LEFT JOIN brews ON brews.bean_id = beans.id
        GROUP BY beans.id ORDER BY MAX(beans.created_at, COALESCE(MAX(brews.started_at), beans.created_at)) DESC, beans.id DESC`);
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

    // 人
    /** 自分が先頭で、あとはゲストを、最近一緒に飲んだ順に並べる。まだ味わいのない人は、足した時刻で並べる。 */
    async listPeople(): Promise<Person[]> {
      const rows = await db.all<PersonRow>(`
        SELECT people.id, people.name FROM people LEFT JOIN tastes ON tastes.person_id = people.id LEFT JOIN brews ON brews.id = tastes.brew_id
        GROUP BY people.id ORDER BY people.id <> ${SELF_ID}, COALESCE(MAX(brews.started_at), people.created_at) DESC, people.id DESC`);
      const counts = await db.all<CountRow>('SELECT person_id, strength, bias, COUNT(*) AS count FROM tastes GROUP BY person_id, strength, bias');
      return rows.map(({ id, name }) => ({
        id, name, counts: counts.filter((row) => row.person_id === id).map(({ strength, bias, count }) => ({ taste: { strength, bias }, count })),
      }));
    },

    /** 名前が空か、すでにいる人と同じなら例外。 */
    async createPerson(name: string): Promise<Person> {
      await assertNameFree(name, null);
      const { lastInsertId } = await db.run('INSERT INTO people (name, created_at) VALUES (?, ?)', [name.trim(), Date.now()]);
      return { id: lastInsertId, name: name.trim(), counts: [] };
    },

    /** 名前の前後の空白を除いて変える。すべての記録の名前が変わる。空にできるのは自分だけで、ほかの人と同じ名前なら例外。 */
    async renamePerson(id: number, name: string): Promise<void> {
      await assertNameFree(name, id);
      const { changes } = await db.run('UPDATE people SET name = ? WHERE id = ?', [name.trim(), id]);
      assertChanged(changes, 'Person', id);
    },

    /** 人と、その人の味わいと招待をすべて消す。抽出は残る。自分は消せない。 */
    async deletePerson(id: number): Promise<void> {
      if (id === SELF_ID) throw new Error('Self cannot be deleted');
      const { changes } = await db.run('DELETE FROM people WHERE id = ?', [id]);
      assertChanged(changes, 'Person', id);
    },

    // 抽出
    /** 開始の新しい順。 */
    async listBrews(): Promise<Brew[]> {
      const tastes = byBrew(await db.all<TasteRow>('SELECT * FROM tastes ORDER BY rowid'));
      const invites = byBrew(await db.all<InviteRow>('SELECT * FROM invites ORDER BY rowid'));
      const rows = await db.all<BrewRow>('SELECT * FROM brews ORDER BY started_at DESC, id DESC');
      return rows.map((row) => toBrew(row, tastes.get(row.id) ?? [], invites.get(row.id) ?? []));
    },

    /** 見つからなければ null。 */
    getBrew,

    /** 味わいも招待もない抽出が作られる。 */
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
     * 豆・総抽出時間・条件・投目・メモを置き換え、並んだ人の味わいを書き換える。並んでいない人の味わいと、届いたメモ、招待には触れない。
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
      await inTransaction(db, async () => {
        await db.run(
          `UPDATE brews SET bean_id = ?, duration_sec = ?, bean_weight = ?, water_weight = ?, grind = ?, water_temp = ?, pours = ?, notes = ? WHERE id = ?`,
          [edit.beanId, edit.durationSec, edit.beanWeight, edit.waterWeight, edit.grind, edit.waterTemp, JSON.stringify(edit.pours), edit.notes, id],
        );
        for (const { personId, taste } of edit.tastes) {
          if (taste === null) await db.run('DELETE FROM tastes WHERE brew_id = ? AND person_id = ?', [id, personId]);
          else {
            assertTaste(taste);
            await db.run(
              `INSERT INTO tastes (brew_id, person_id, strength, bias) VALUES (?, ?, ?, ?)
               ON CONFLICT (brew_id, person_id) DO UPDATE SET strength = excluded.strength, bias = excluded.bias`,
              [id, personId, taste.strength, taste.bias],
            );
          }
        }
      });
      return requireBrew(id);
    },

    async deleteBrew(id: number): Promise<void> {
      const { changes } = await db.run('DELETE FROM brews WHERE id = ?', [id]);
      assertChanged(changes, 'Brew', id);
    },

    /** 足したまま確定していない抽出を消す。招待を出しているか、招待で届いた味わいがあれば、消さずに残す。 */
    async discardBrew(id: number): Promise<void> {
      await db.run(
        'DELETE FROM brews WHERE id = ? AND id NOT IN (SELECT brew_id FROM invites) AND id NOT IN (SELECT brew_id FROM tastes)',
        [id],
      );
    },

    /**
     * 終了を取り消す。抽出を消し、「終了」を押す直前の計測中の状態を入れる。1 つのトランザクションで行う。
     * 豆は抽出のいまの豆（消されていれば豆なし）にそろえる。返すのは、入れた計測中の状態。
     */
    async reopenBrew(id: number, session: TimerSession): Promise<TimerSession> {
      const reopened = { ...session, beanId: (await requireBrew(id)).beanId };
      await inTransaction(db, async () => {
        await db.run('DELETE FROM brews WHERE id = ?', [id]);
        await saveTimerSession(reopened);
      });
      return reopened;
    },

    // 招待
    /** 抽出と人の組に招待を付ける。その組の前の招待は置き換える。 */
    async saveInvite(id: number, invite: Invite): Promise<Brew> {
      assertInvite(invite);
      await db.run(
        `INSERT INTO invites (id, brew_id, person_id, url, key, expires_at, received_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (brew_id, person_id) DO UPDATE SET id = excluded.id, url = excluded.url, key = excluded.key, expires_at = excluded.expires_at, received_at = excluded.received_at`,
        [invite.id, id, invite.personId, invite.url, invite.key, invite.expiresAt, invite.receivedAt],
      );
      return requireBrew(id);
    },

    /** 抽出の招待を 1 つ消す。その人の味わいとメモには触れない。招待がなければ例外。 */
    async deleteInvite(id: number, inviteId: string): Promise<Brew> {
      const { changes } = await db.run('DELETE FROM invites WHERE brew_id = ? AND id = ?', [id, inviteId]);
      if (changes !== 1) throw new Error('Invite not found');
      return requireBrew(id);
    },

    /**
     * 招待に届いた回答を、その招待を渡した人の味わいとメモにする。手で選んでおいた味わいは置き換え、ほかの人と、抽出のほかの内容には触れない。
     * 取り込み済みの回答なら何もしない。招待が消えているか、作り直されていれば例外。
     */
    async receiveAnswer(inviteId: string, { taste, notes, answeredAt }: InviteAnswer): Promise<void> {
      assertTaste(taste);
      if ([...notes].length > ANSWER_NOTES_MAX_LENGTH) throw new Error(`Answer notes must be up to ${ANSWER_NOTES_MAX_LENGTH} characters`);
      await inTransaction(db, async () => {
        const [invite] = await db.all<InviteRow>('SELECT * FROM invites WHERE id = ?', [inviteId]);
        if (!invite) throw new Error('Invite not found');
        if (answeredAt <= invite.received_at) return;
        await db.run(
          `INSERT INTO tastes (brew_id, person_id, strength, bias, notes) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (brew_id, person_id) DO UPDATE SET strength = excluded.strength, bias = excluded.bias, notes = excluded.notes`,
          [invite.brew_id, invite.person_id, taste.strength, taste.bias, notes],
        );
        await db.run('UPDATE invites SET received_at = ? WHERE id = ?', [answeredAt, inviteId]);
      });
    },

    // プリセット。抽出と計測中の状態とは結び付かない
    /** 新しく登録した順。 */
    async listPresets(): Promise<Preset[]> {
      return (await db.all<PresetRow>('SELECT * FROM presets ORDER BY created_at DESC, id DESC')).map(toPreset);
    },

    /** 選んでいないプリセットを足す。名前が空か、ほかのプリセットと同じなら例外。 */
    async createPreset(input: PresetInput): Promise<Preset> {
      return { ...input, name: input.name.trim(), id: await insertPreset(input, Date.now()), selected: false };
    },

    /** 最初のプリセットを足して選ぶ。この端末に 1 度でもあれば（消したあとを含む）、何もしない。同じ名前のプリセットがあれば、後ろに番号を付ける。 */
    async addFirstPreset(): Promise<void> {
      await inTransaction(db, async () => {
        if ((await db.all('SELECT uid FROM sync_records WHERE uid = ?', [FIRST_PRESET_UID])).length > 0) return;
        const presets = await db.all<{ name: string }>('SELECT name FROM presets');
        const name = availableName(FIRST_PRESET.name, (candidate) => presets.some((preset) => preset.name === candidate));
        const id = await insertPreset({ ...FIRST_PRESET, name }, 0);
        await db.run(`UPDATE sync_records SET uid = ?, edited_at = ? WHERE kind = 'presets' AND row_id = ?`, [FIRST_PRESET_UID, UNTOUCHED, id]);
        await changeSelected(id);
      });
    },

    /** 名前が空か、ほかのプリセットと同じなら例外。選んでいるかどうかは変わらない。 */
    async updatePreset(id: number, input: PresetInput): Promise<void> {
      const { changes } = await db.run('UPDATE presets SET name = ?, country = ?, bean_weight = ?, water_weight = ?, grind = ?, water_temp = ?, pours = ? WHERE id = ?', [...presetParams(input), id]);
      assertChanged(changes, 'Preset', id);
    },

    async deletePreset(id: number): Promise<void> {
      const untouched = await db.all('SELECT uid FROM sync_records WHERE uid = ? AND row_id = ? AND edited_at = ?', [FIRST_PRESET_UID, id, UNTOUCHED]);
      const { changes } = await db.run('DELETE FROM presets WHERE id = ?', [id]);
      assertChanged(changes, 'Preset', id);
      if (untouched.length > 0) await db.run('UPDATE sync_records SET edited_at = ? WHERE uid = ?', [UNTOUCHED_DELETED, FIRST_PRESET_UID]);
    },

    /** 選ぶプリセットを替える。null なら、どれも選ばない。 */
    async selectPreset(id: number | null): Promise<void> {
      await inTransaction(db, () => changeSelected(id));
    },

    // 計測中の状態（常に 1 件）
    saveTimerSession,

    /** 計測中でなければ null。 */
    loadTimerSession,

    async clearTimerSession(): Promise<void> {
      await db.run('DELETE FROM timer_session');
    },
  };
}

export type Repository = ReturnType<typeof createRepository>
