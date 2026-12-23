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
  type Taste,
  type TimerSession,
} from '../domain/types';
import { isNameTaken, personLabel, SELF_ID } from '../domain/people';
import { assertPours } from '../logic/pours';
import { availableName, inTransaction, type Db } from './db';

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
  invite: string | null
}

type PersonRow = { id: number; name: string }

type CountRow = { person_id: number; strength: number; bias: number; count: number }

type TasteRow = { brew_id: number; person_id: number; strength: number; bias: number; notes: string }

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

const toPersonTaste = (row: TasteRow): PersonTaste => ({
  personId: row.person_id, taste: { strength: row.strength, bias: row.bias }, notes: row.notes,
});

function toBrew(row: BrewRow, tastes: PersonTaste[]): Brew {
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
    tastes,
    invite: row.invite === null ? null : (JSON.parse(row.invite) as Invite),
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
    return toBrew(rows[0], (await db.all<TasteRow>('SELECT * FROM tastes WHERE brew_id = ? ORDER BY rowid', [id])).map(toPersonTaste));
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

  /** 人を足して、その id を返す。名前が空か、すでにいる人と同じなら例外。 */
  async function insertPerson(name: string): Promise<number> {
    await assertNameFree(name, null);
    return (await db.run('INSERT INTO people (name, created_at) VALUES (?, ?)', [name.trim(), Date.now()])).lastInsertId;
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
    /** 自分が先頭で、あとは最近一緒に飲んだ順。まだ味わいのない人は、足した時刻で並べる。 */
    async listPeople(): Promise<Person[]> {
      const rows = await db.all<PersonRow>(`
        SELECT people.id, people.name FROM people LEFT JOIN tastes ON tastes.person_id = people.id LEFT JOIN brews ON brews.id = tastes.brew_id
        GROUP BY people.id ORDER BY people.id <> ${SELF_ID}, COALESCE(MAX(brews.started_at), people.created_at) DESC, people.id DESC`);
      const counts = await db.all<CountRow>('SELECT person_id, strength, bias, COUNT(*) AS count FROM tastes GROUP BY person_id, strength, bias');
      return rows.map(({ id, name }) => ({
        id, name, counts: counts.filter((row) => row.person_id === id).map(({ strength, bias, count }) => ({ taste: { strength, bias }, count })),
      }));
    },

    async createPerson(name: string): Promise<Person> {
      return { id: await insertPerson(name), name: name.trim(), counts: [] };
    },

    /** 名前の前後の空白を除いて変える。すべての記録の名前が変わる。空にできるのは自分だけで、ほかの人と同じ名前なら例外。 */
    async renamePerson(id: number, name: string): Promise<void> {
      await assertNameFree(name, id);
      const { changes } = await db.run('UPDATE people SET name = ? WHERE id = ?', [name.trim(), id]);
      assertChanged(changes, 'Person', id);
    },

    /** 人と、その人の味わいをすべて消す。抽出は残る。自分は消せない。 */
    async deletePerson(id: number): Promise<void> {
      if (id === SELF_ID) throw new Error('Self cannot be deleted');
      const { changes } = await db.run('DELETE FROM people WHERE id = ?', [id]);
      assertChanged(changes, 'Person', id);
    },

    // 抽出
    /** 開始の新しい順。 */
    async listBrews(): Promise<Brew[]> {
      const tastes = new Map<number, PersonTaste[]>();
      for (const row of await db.all<TasteRow>('SELECT * FROM tastes ORDER BY rowid')) {
        tastes.set(row.brew_id, [...(tastes.get(row.brew_id) ?? []), toPersonTaste(row)]);
      }
      const rows = await db.all<BrewRow>('SELECT * FROM brews ORDER BY started_at DESC, id DESC');
      return rows.map((row) => toBrew(row, tastes.get(row.id) ?? []));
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

    // 招待
    /** 抽出に招待を付ける。前の招待は置き換える。 */
    async saveInvite(id: number, invite: Invite): Promise<Brew> {
      assertInvite(invite);
      const { changes } = await db.run('UPDATE brews SET invite = ? WHERE id = ?', [JSON.stringify(invite), id]);
      assertChanged(changes, 'Brew', id);
      return requireBrew(id);
    },

    /**
     * 招待に届いた回答（書かれた順）のうち、まだ取り込んでいないものを味わいとして入れる。抽出のほかの内容には触れない。
     * 同じ端末からの書き直しは、前の行を新しい内容にする。初めての回答は、同じ名前の人の味わいにし（手で選んでおいた味わいは置き換える）、いなければ人を足す。
     * 自分と同じ名前か、この抽出にもう別の端末の回答がある名前なら、別の人なので、名前の後ろに番号を付ける。
     */
    async receiveAnswers(id: number, inviteId: string, answers: readonly InviteAnswer[]): Promise<Brew> {
      await inTransaction(db, async () => {
        const { invite } = await requireBrew(id);
        if (invite?.id !== inviteId) throw new Error('Invite not found');
        const [self] = await db.all<PersonRow>('SELECT * FROM people WHERE id = ?', [SELF_ID]);
        for (const { id: answerId, name, taste, notes, answeredAt } of answers) {
          if (answeredAt <= invite.receivedAt) continue;
          assertTaste(taste);
          if ([...notes].length > ANSWER_NOTES_MAX_LENGTH) throw new Error(`Answer notes must be up to ${ANSWER_NOTES_MAX_LENGTH} characters`);
          const rewritten = await db.all('SELECT 1 FROM tastes WHERE brew_id = ? AND answer_id = ?', [id, answerId]);
          if (rewritten.length > 0) {
            await db.run('UPDATE tastes SET strength = ?, bias = ?, notes = ? WHERE brew_id = ? AND answer_id = ?', [taste.strength, taste.bias, notes, id, answerId]);
            continue;
          }
          const available = await availableName(name.trim(), async (candidate) => candidate === personLabel(self) || (await db.all(
            'SELECT 1 FROM tastes JOIN people ON people.id = person_id WHERE brew_id = ? AND name = ? AND answer_id IS NOT NULL', [id, candidate],
          )).length > 0);
          const [person] = await db.all<{ id: number }>('SELECT id FROM people WHERE name = ?', [available]);
          await db.run(
            `INSERT INTO tastes (brew_id, person_id, strength, bias, notes, answer_id) VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT (brew_id, person_id) DO UPDATE SET strength = excluded.strength, bias = excluded.bias, notes = excluded.notes, answer_id = excluded.answer_id`,
            [id, person?.id ?? await insertPerson(available), taste.strength, taste.bias, notes, answerId],
          );
        }
        const receivedAt = Math.max(invite.receivedAt, ...answers.map((answer) => answer.answeredAt));
        await db.run('UPDATE brews SET invite = ? WHERE id = ?', [JSON.stringify({ ...invite, receivedAt }), id]);
      });
      return requireBrew(id);
    },

    // 計測中の状態（常に 1 件）
    saveTimerSession,

    /** 計測中でなければ null。 */
    loadTimerSession,

    async clearTimerSession(): Promise<void> {
      await db.run('DELETE FROM timer_session');
    },

    // すべて
    /** 豆・抽出・自分のほかの人・計測中の状態を消し、自分の名前を空にする。1 つのトランザクションで行い、版の番号と番号の採番は残す。 */
    async clearAll(): Promise<void> {
      await inTransaction(db, async () => {
        await db.run('DELETE FROM brews');
        await db.run('DELETE FROM beans');
        await db.run('DELETE FROM people WHERE id <> ?', [SELF_ID]);
        await db.run(`UPDATE people SET name = '' WHERE id = ?`, [SELF_ID]);
        await db.run('DELETE FROM timer_session');
      });
    },
  };
}

export type Repository = ReturnType<typeof createRepository>
