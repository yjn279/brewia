import { createTestDb } from './testing';
import { createQueue, type Db } from './db';
import { createRepository, type Repository } from './repository';
import { SELF_ID, tasteOf } from '../domain/people';
import type { BeanInput, Brew, BrewEdit, InviteAnswer, NewBrew, Taste } from '../domain/types';

const bean: BeanInput = {
  name: 'ゲイシャ',
  roaster: 'テスト焙煎所',
  country: 'panama',
  region: '',
  farm: '',
  variety: '',
  process: 'washed',
  roast: 'light',
  priceJpy: 1800,
  notes: '',
};

const brewOf = (beanId: number | null, startedAt: number): NewBrew => ({
  beanId,
  startedAt,
  durationSec: 150,
  beanWeight: 15,
  waterWeight: 250,
  grind: null,
  waterTemp: 92,
  pours: [{ start: 0, end: 20, water: 50 }, { start: 30, end: 40, water: null }],
  notes: '',
});

const editOf = (brew: Brew): BrewEdit => ({
  beanId: brew.beanId,
  durationSec: brew.durationSec,
  beanWeight: brew.beanWeight,
  waterWeight: brew.waterWeight,
  grind: brew.grind,
  waterTemp: brew.waterTemp,
  pours: brew.pours,
  notes: brew.notes,
  tastes: brew.tastes,
});
const own = (taste: Taste | null) => ({ personId: SELF_ID, taste });

let repo: Repository;
beforeEach(async () => {
  repo = createRepository(await createTestDb());
});

describe('beans', () => {
  it('作成・取得・更新ができ、未設定は null で残る', async () => {
    const created = await repo.createBean({ ...bean, country: null, roast: null, priceJpy: null });
    expect(created.country).toBeNull();
    expect(created.priceJpy).toBeNull();
    const updated = await repo.updateBean(created.id, bean);
    expect(updated).toMatchObject({ id: created.id, country: 'panama', priceJpy: 1800 });
    expect(await repo.getBean(created.id)).toEqual(updated);
    expect(await repo.listBeans()).toHaveLength(1);
  });

  it('最後に淹れた時刻と登録した時刻の、新しいほうを比べて新しい順に並べる', async () => {
    const names = async () => (await repo.listBeans()).map(({ name }) => name);
    const [a, b, c] = [await repo.createBean({ ...bean, name: 'A' }), await repo.createBean({ ...bean, name: 'B' }), await repo.createBean({ ...bean, name: 'C' })];
    expect(await names()).toEqual(['C', 'B', 'A']);
    const future = Date.now() + 1_000_000;
    await repo.createBrew(brewOf(b.id, future));
    await repo.createBrew(brewOf(a.id, future + 1));
    // 登録より前の抽出と、その豆のほかの抽出より前の抽出では、並びが変わらない。
    await repo.createBrew(brewOf(c.id, 1));
    await repo.createBrew(brewOf(b.id, 2));
    await repo.createBrew(brewOf(null, future + 2));
    expect(await names()).toEqual(['A', 'B', 'C']);
  });

  it('ロースターが空の豆を登録・編集でき、読むと空のロースター', async () => {
    const created = await repo.createBean({ ...bean, roaster: '　' });
    expect(created.roaster).toBe('');
    expect((await repo.updateBean(created.id, bean)).roaster).toBe('テスト焙煎所');
    expect((await repo.updateBean(created.id, { ...bean, roaster: '' })).roaster).toBe('');
    expect((await repo.listBeans())[0].roaster).toBe('');
  });

  it('必須項目・価格・選択肢が不正なら例外', async () => {
    await expect(repo.createBean({ ...bean, name: ' ' })).rejects.toThrow();
    await expect(repo.createBean({ ...bean, priceJpy: -1 })).rejects.toThrow();
    await expect(repo.createBean({ ...bean, priceJpy: 1.5 })).rejects.toThrow();
    await expect(repo.updateBean(999, bean)).rejects.toThrow();
  });

  it('豆を削除すると、その豆の抽出は豆なしで残り、他の豆の抽出は変わらない', async () => {
    const a = await repo.createBean(bean);
    const b = await repo.createBean({ ...bean, name: '別の豆' });
    const orphan = await repo.createBrew(brewOf(a.id, 1));
    const kept = await repo.createBrew(brewOf(b.id, 2));
    await repo.deleteBean(a.id);
    expect(await repo.getBean(a.id)).toBeNull();
    expect(await repo.listBrews()).toEqual([kept, { ...orphan, beanId: null }]);
    await expect(repo.deleteBean(a.id)).rejects.toThrow();
  });

  it('計測中の豆を削除すると、計測は豆なしで続く（他の豆の削除では変わらない）', async () => {
    const a = await repo.createBean(bean);
    const b = await repo.createBean({ ...bean, name: '別の豆' });
    const session = { beanId: a.id, startedAt: 1000, beanWeight: null, waterWeight: null, grind: null, waterTemp: null, pours: [{ start: 0, end: null, water: null }] };
    await repo.saveTimerSession(session);
    await repo.deleteBean(b.id);
    expect(await repo.loadTimerSession()).toEqual(session);
    await repo.deleteBean(a.id);
    expect(await repo.loadTimerSession()).toEqual({ ...session, beanId: null });
  });
});

describe('brews', () => {
  it('作成すると味わいも招待もなく、投目が復元される', async () => {
    const b = await repo.createBean(bean);
    const brew = await repo.createBrew(brewOf(b.id, 1));
    expect(brew).toMatchObject({ tastes: [], invite: null });
    expect(brew.grind).toBeNull();
    expect(brew.pours).toEqual([{ start: 0, end: 20, water: 50 }, { start: 30, end: 40, water: null }]);
    expect(brew.durationSec).toBe(150);
  });

  it('総抽出時間を計っていない抽出（null）が作れ、null のまま読み出せる', async () => {
    const brew = await repo.createBrew({ ...brewOf(null, 1), durationSec: null, pours: [] });
    expect(brew.durationSec).toBeNull();
    expect(await repo.getBrew(brew.id)).toEqual(brew);
    expect(await repo.listBrews()).toEqual([brew]);
    const edited = await repo.updateBrew(brew.id, { ...editOf(brew), notes: 'あとから' });
    expect(edited.durationSec).toBeNull();
    const measured = await repo.updateBrew(brew.id, { ...editOf(edited), durationSec: 0 });
    expect(measured.durationSec).toBe(0);
    expect((await repo.updateBrew(brew.id, { ...editOf(measured), durationSec: null })).durationSec).toBeNull();
  });

  it.each([-1, 1.5, NaN])('総抽出時間が null でも 0 以上の整数でもなければ例外: %s', async (durationSec) => {
    await expect(repo.createBrew({ ...brewOf(null, 1), durationSec })).rejects.toThrow('duration');
    expect(await repo.listBrews()).toEqual([]);
    const brew = await repo.createBrew(brewOf(null, 1));
    await expect(repo.updateBrew(brew.id, { ...editOf(brew), durationSec })).rejects.toThrow('duration');
    expect((await repo.getBrew(brew.id))?.durationSec).toBe(150);
  });

  it('豆なしの抽出が作れる', async () => {
    const brew = await repo.createBrew(brewOf(null, 1));
    expect(brew.beanId).toBeNull();
    expect(await repo.listBrews()).toEqual([brew]);
  });

  it('豆量・湯量の未入力（null）を保存でき、0 以下は拒否する', async () => {
    const brew = await repo.createBrew({ ...brewOf(null, 1), beanWeight: null, waterWeight: null });
    expect(brew).toMatchObject({ beanWeight: null, waterWeight: null });
    await expect(repo.createBrew({ ...brewOf(null, 1), beanWeight: 0 })).rejects.toThrow();
    await expect(repo.createBrew({ ...brewOf(null, 1), waterWeight: -1 })).rejects.toThrow();
    await expect(repo.updateBrew(brew.id, { ...editOf(brew), waterWeight: 0 })).rejects.toThrow();
  });

  it('存在しない豆の抽出は作れない', async () => {
    await expect(repo.createBrew(brewOf(999, 1))).rejects.toThrow();
  });

  it('味わい 0 と未記録を区別し、消去で未記録に戻る', async () => {
    const brew = await repo.createBrew(brewOf(null, 1));
    const rate = async (taste: Taste | null) => tasteOf(await repo.updateBrew(brew.id, { ...editOf(brew), tastes: [own(taste)] }), SELF_ID);
    expect(await rate({ strength: 0, bias: 0 })).toEqual({ strength: 0, bias: 0 });
    expect(await rate({ strength: 1, bias: -1 })).toEqual({ strength: 1, bias: -1 });
    expect(await rate(null)).toBeNull();
    expect(await rate(null)).toBeNull();
  });

  it('−1〜+1 以外・非整数の味わいは例外で、ほかの書き換えも残さない', async () => {
    const brew = await repo.createBrew(brewOf(null, 1));
    for (const taste of [{ strength: 2, bias: 0 }, { strength: 0, bias: -2 }, { strength: 0, bias: 0.5 }]) {
      await expect(repo.updateBrew(brew.id, { ...editOf(brew), notes: '残らない', tastes: [own({ strength: 0, bias: 0 }), own(taste)] })).rejects.toThrow('Taste');
    }
    expect(await repo.getBrew(brew.id)).toEqual(brew);
  });

  it.each([[2, 0], [-2, 0], [0, 2], [0, -2]])('保存先の列も −1〜+1 以外を拒否する: 濃さ %s、偏り %s', async (strength, bias) => {
    const db = await createTestDb();
    const brew = await createRepository(db).createBrew(brewOf(null, 1));
    await expect(db.run('INSERT INTO tastes (brew_id, person_id, strength, bias) VALUES (?, ?, ?, ?)', [brew.id, SELF_ID, strength, bias])).rejects.toThrow('CHECK');
  });

  it('いない人の味わいは保存できない', async () => {
    const brew = await repo.createBrew(brewOf(null, 1));
    await expect(repo.updateBrew(brew.id, { ...editOf(brew), tastes: [{ personId: 99, taste: { strength: 0, bias: 0 } }] })).rejects.toThrow('FOREIGN KEY');
    expect(await repo.getBrew(brew.id)).toEqual(brew);
  });

  it('豆・総抽出時間・条件・投目・メモ・何人かの味わいを 1 回で書き換え、並べた順に持つ', async () => {
    const a = await repo.createBean(bean);
    const b = await repo.createBean({ ...bean, name: 'B' });
    const friend = await repo.createPerson('ゆい');
    const brew = await repo.createBrew(brewOf(a.id, 1));
    const updated = await repo.updateBrew(brew.id, {
      beanId: b.id,
      durationSec: 175,
      beanWeight: 16,
      waterWeight: 260,
      grind: 12,
      waterTemp: null,
      pours: [{ start: 0, end: 20, water: 60 }, { start: 30, end: 40, water: 260 }],
      notes: 'メモ',
      tastes: [{ personId: friend.id, taste: { strength: -1, bias: 0 } }, own({ strength: 1, bias: 1 })],
    });
    expect(updated).toMatchObject({
      id: brew.id, beanId: b.id, beanWeight: 16, grind: 12, waterTemp: null, notes: 'メモ', startedAt: 1, durationSec: 175,
      pours: [{ start: 0, end: 20, water: 60 }, { start: 30, end: 40, water: 260 }],
      tastes: [{ personId: friend.id, taste: { strength: -1, bias: 0 }, notes: '' }, { ...own({ strength: 1, bias: 1 }), notes: '' }],
    });
    expect(await repo.getBrew(brew.id)).toEqual(updated);
    expect((await repo.updateBrew(brew.id, { ...editOf(updated), beanId: null })).beanId).toBeNull();
    await expect(repo.updateBrew(999, editOf(updated))).rejects.toThrow();
  });

  it('並べていない人の味わいには触れない', async () => {
    const friend = await repo.createPerson('ゆい');
    const brew = await repo.createBrew(brewOf(null, 1));
    await repo.updateBrew(brew.id, { ...editOf(brew), tastes: [{ personId: friend.id, taste: { strength: -1, bias: 0 } }] });
    const saved = await repo.updateBrew(brew.id, { ...editOf(brew), tastes: [own({ strength: 1, bias: 1 })] });
    expect(saved.tastes.map(({ personId }) => personId)).toEqual([friend.id, SELF_ID]);
  });

  it.each([
    ['注ぎ始めが減る', [{ start: 30, end: null, water: null }, { start: 20, end: null, water: null }]],
    ['注ぎ終わりが注ぎ始めより前', [{ start: 30, end: 20, water: null }]],
    ['前の投目の注ぎ終わりより前に注ぎ始める', [{ start: 0, end: 30, water: null }, { start: 20, end: 40, water: null }]],
    ['累計湯量が減る', [{ start: 0, end: 10, water: 100 }, { start: 20, end: 30, water: 90 }]],
    ['累計湯量が湯量より多い', [{ start: 0, end: 10, water: 251 }]],
  ])('投目の並びの誤りを拒否する: %s', async (_, pours) => {
    await expect(repo.createBrew({ ...brewOf(null, 1), pours })).rejects.toThrow();
    const brew = await repo.createBrew(brewOf(null, 2));
    await expect(repo.updateBrew(brew.id, { ...editOf(brew), pours })).rejects.toThrow();
  });

  it('保存済みの投目が並びの規則を満たさない記録（移した記録）でも、投目と湯量を変えなければ書き換えられる', async () => {
    const db = await createTestDb();
    const direct = createRepository(db);
    const brew = await direct.createBrew(brewOf(null, 1));
    const broken = [{ start: 0, end: null, water: 300 }, { start: 20, end: null, water: 100 }];
    await db.run('UPDATE brews SET pours = ? WHERE id = ?', [JSON.stringify(broken), brew.id]);
    const stored = await direct.getBrew(brew.id);
    if (!stored) throw new Error('抽出がありません');
    const tastes = [own({ strength: 1, bias: -1 })];
    const saved = await direct.updateBrew(brew.id, { ...editOf(stored), tastes, notes: 'メモ' });
    expect(saved).toMatchObject({ pours: broken, tastes, notes: 'メモ' });
    await expect(direct.updateBrew(brew.id, { ...editOf(saved), waterWeight: 260 })).rejects.toThrow();
    await expect(direct.updateBrew(brew.id, { ...editOf(saved), pours: [broken[0], { ...broken[1], water: 120 }] })).rejects.toThrow();
  });

  it('保存済みの時刻が前後逆の記録（前の版で作った記録）でも、時刻を変えなければ累計湯量と湯量を書き換えられ、時刻を変えると拒否する', async () => {
    const db = await createTestDb();
    const direct = createRepository(db);
    const brew = await direct.createBrew(brewOf(null, 1));
    const reversed = [{ start: 0, end: 40, water: 50 }, { start: 30, end: 45, water: 200 }];
    await db.run('UPDATE brews SET pours = ? WHERE id = ?', [JSON.stringify(reversed), brew.id]);
    const stored = await direct.getBrew(brew.id);
    if (!stored) throw new Error('抽出がありません');
    const watered = [reversed[0], { ...reversed[1], water: 240 }];
    expect(await direct.updateBrew(brew.id, { ...editOf(stored), waterWeight: 260, pours: watered })).toMatchObject({ waterWeight: 260, pours: watered });
    await expect(direct.updateBrew(brew.id, { ...editOf(stored), pours: [reversed[0], { ...reversed[1], end: 50 }] })).rejects.toThrow();
  });

  it('一覧は新しい順で、それぞれの味わいを持つ。削除すると、その味わいも消える', async () => {
    const a = await repo.createBean(bean);
    const friend = await repo.createPerson('ゆい');
    const old = await repo.createBrew(brewOf(a.id, 1));
    const other = await repo.createBrew(brewOf(null, 2));
    const recent = await repo.createBrew(brewOf(a.id, 3));
    const rate = (brew: Brew, tastes: BrewEdit['tastes']) => repo.updateBrew(brew.id, { ...editOf(brew), tastes });
    const [ratedOld, ratedRecent] = [await rate(old, [own({ strength: 0, bias: 1 })]), await rate(recent, [own({ strength: 1, bias: 0 }), { personId: friend.id, taste: { strength: 0, bias: 0 } }])];
    expect(await repo.listBrews()).toEqual([ratedRecent, other, ratedOld]);
    await repo.deleteBrew(recent.id);
    expect(await repo.getBrew(recent.id)).toBeNull();
    await expect(repo.deleteBrew(recent.id)).rejects.toThrow();
    expect((await repo.listPeople()).map(({ counts }) => counts)).toEqual([[{ taste: { strength: 0, bias: 1 }, count: 1 }], []]);
  });
});

describe('人', () => {
  const names = async () => (await repo.listPeople()).map(({ name }) => name);

  it('初めは名前のない自分だけがいる', async () => {
    expect(await repo.listPeople()).toEqual([{ id: SELF_ID, name: '', counts: [] }]);
  });

  it('自分を先頭に、最近一緒に飲んだ順に並べ、まだ飲んでいない人は足した時刻で比べる', async () => {
    const [a, b, c] = [await repo.createPerson('A'), await repo.createPerson('B'), await repo.createPerson('C')];
    expect(await names()).toEqual(['', 'C', 'B', 'A']);
    const taste = { strength: 0, bias: 0 };
    const rate = async (startedAt: number, ids: number[]) => {
      const brew = await repo.createBrew(brewOf(null, startedAt));
      await repo.updateBrew(brew.id, { ...editOf(brew), tastes: ids.map((personId) => ({ personId, taste })) });
    };
    const future = Date.now() + 1_000_000;
    await rate(future, [b.id]);
    await rate(future + 1, [a.id]);
    await rate(1, [c.id, b.id]);
    expect(await names()).toEqual(['', 'A', 'B', 'C']);
  });

  it('これまでの味わいを、味わいごとの回数で返す', async () => {
    const friend = await repo.createPerson('ゆい');
    for (const [strength, bias] of [[1, -1], [0, 0], [1, -1]]) {
      const brew = await repo.createBrew(brewOf(null, 1));
      await repo.updateBrew(brew.id, { ...editOf(brew), tastes: [{ personId: friend.id, taste: { strength, bias } }] });
    }
    const [self, other] = await repo.listPeople();
    expect(self.counts).toEqual([]);
    expect(other.counts).toHaveLength(2);
    expect(other.counts).toEqual(expect.arrayContaining([{ taste: { strength: 1, bias: -1 }, count: 2 }, { taste: { strength: 0, bias: 0 }, count: 1 }]));
  });

  it('名前の前後の空白を除いて足し、変えられる。空にできるのは自分だけ', async () => {
    const friend = await repo.createPerson('  ゆい ');
    expect(friend).toEqual({ id: expect.any(Number), name: 'ゆい', counts: [] });
    await repo.renamePerson(friend.id, ' 結衣 ');
    await repo.renamePerson(SELF_ID, 'ゆう');
    expect(await names()).toEqual(['ゆう', '結衣']);
    await expect(repo.renamePerson(friend.id, ' ')).rejects.toThrow('CHECK');
    await expect(repo.createPerson(' ')).rejects.toThrow('CHECK');
    await repo.renamePerson(SELF_ID, ' ');
    expect(await names()).toEqual(['', '結衣']);
    await expect(repo.renamePerson(99, 'A')).rejects.toThrow('not found');
  });

  it('自分を含むほかの人と同じ名前にはできない。名前を決めていない自分の名前は「自分」', async () => {
    const friend = await repo.createPerson('ゆい');
    await expect(repo.createPerson('ゆい')).rejects.toThrow('taken');
    await expect(repo.createPerson(' 自分 ')).rejects.toThrow('taken');
    await expect(repo.renamePerson(friend.id, '自分')).rejects.toThrow('taken');
    await expect(repo.renamePerson(SELF_ID, 'ゆい')).rejects.toThrow('taken');
    await repo.renamePerson(SELF_ID, 'ゆう');
    await expect(repo.renamePerson(friend.id, 'ゆう')).rejects.toThrow('taken');
    expect(await names()).toEqual(['ゆう', 'ゆい']);
    // 自分が名前を決めれば「自分」は空くが、そのあいだに「自分」という人がいれば、自分の名前を空に戻せない。
    await repo.renamePerson(friend.id, '自分');
    await expect(repo.renamePerson(SELF_ID, '')).rejects.toThrow('taken');
    await repo.renamePerson(SELF_ID, 'ゆう');
    await repo.renamePerson(friend.id, '自分');
    expect(await names()).toEqual(['ゆう', '自分']);
  });

  it('消すと、その人の味わいも消え、抽出とほかの人の味わいは残る。自分は消せない', async () => {
    const friend = await repo.createPerson('ゆい');
    const brew = await repo.createBrew(brewOf(null, 1));
    const rated = await repo.updateBrew(brew.id, { ...editOf(brew), tastes: [own({ strength: 1, bias: 0 }), { personId: friend.id, taste: { strength: 0, bias: 0 } }] });
    await repo.deletePerson(friend.id);
    expect(await repo.listBrews()).toEqual([{ ...rated, tastes: [rated.tastes[0]] }]);
    expect(await names()).toEqual(['']);
    await expect(repo.deletePerson(friend.id)).rejects.toThrow('not found');
    await expect(repo.deletePerson(SELF_ID)).rejects.toThrow('Self');
    expect((await repo.createPerson('ゆい')).id).not.toBe(friend.id);
  });
});

describe('招待と回答', () => {
  const invite = { id: 'a'.repeat(64), url: 'https://example.com/i#token', key: 'key', expiresAt: 10_000, receivedAt: 0 };
  const answer = (id: string, name: string, answeredAt: number, taste = { strength: 1, bias: -1 }, notes = ''): InviteAnswer => ({ id: id.repeat(64), name, taste, notes, answeredAt });
  /** 抽出の味わいを、[名前, 濃さ, 偏り, メモ] にする。 */
  async function shown(id: number) {
    const people = await repo.listPeople();
    return (await repo.getBrew(id))!.tastes.map(({ personId, taste, notes }) => [people.find((person) => person.id === personId)!.name, taste.strength, taste.bias, notes]);
  }
  async function invited(tastes: BrewEdit['tastes'] = []): Promise<Brew> {
    await repo.renamePerson(SELF_ID, 'ゆう');
    const brew = await repo.createBrew({ ...brewOf(null, 1), notes: 'メモ' });
    await repo.updateBrew(brew.id, { ...editOf(brew), tastes });
    return repo.saveInvite(brew.id, invite);
  }

  it('招待を保存でき、置き換えられる。ほかの内容は変わらない', async () => {
    const brew = await invited([own({ strength: 0, bias: 0 })]);
    expect(brew).toMatchObject({ invite, notes: 'メモ', tastes: [own({ strength: 0, bias: 0 })] });
    const next = { ...invite, id: 'b'.repeat(64) };
    expect(await repo.saveInvite(brew.id, next)).toEqual({ ...brew, invite: next });
    expect((await repo.updateBrew(brew.id, { ...editOf(brew), notes: '' })).invite).toEqual(next);
    await expect(repo.saveInvite(999, invite)).rejects.toThrow('not found');
  });

  it.each([
    ['id が 64 桁の 16 進でない', { id: 'abc' }], ['URL が空', { url: '' }], ['鍵が空', { key: '' }], ['期限が正の整数でない', { expiresAt: 0 }],
  ])('招待の形の誤り（%s）は例外', async (_, broken) => {
    const brew = await invited();
    await expect(repo.saveInvite(brew.id, { ...invite, ...broken })).rejects.toThrow('Invite');
    expect(await repo.getBrew(brew.id)).toEqual(brew);
  });

  it('初めての人は足し、同じ名前の人がいればその人の味わいにして、ほかの内容は変えない', async () => {
    const friend = await repo.createPerson('ゆい');
    const brew = await invited([own({ strength: 0, bias: 0 })]);
    const saved = await repo.receiveAnswers(brew.id, invite.id, [answer('1', ' はるか ', 100, { strength: 0, bias: 1 }, '香りがいい'), answer('2', 'ゆい', 200)]);
    expect(await shown(brew.id)).toEqual([['ゆう', 0, 0, ''], ['はるか', 0, 1, '香りがいい'], ['ゆい', 1, -1, '']]);
    expect(saved.tastes[2].personId).toBe(friend.id);
    expect(saved).toEqual({ ...brew, tastes: saved.tastes, invite: { ...invite, receivedAt: 200 } });
    expect(await repo.listPeople()).toHaveLength(3);
  });

  it('自分がその人の代わりに選んでいた味わいは、届いた内容に置き換える', async () => {
    const friend = await repo.createPerson('ゆい');
    const brew = await invited([{ personId: friend.id, taste: { strength: -1, bias: 0 } }]);
    await repo.receiveAnswers(brew.id, invite.id, [answer('1', 'ゆい', 100, { strength: 0, bias: 1 }, 'メモ')]);
    expect(await shown(brew.id)).toEqual([['ゆい', 0, 1, 'メモ']]);
  });

  it('同じ端末からの書き直しは、名前を直していても、アプリで名前を変えていても、同じ人の味わいを新しい内容にする', async () => {
    const brew = await invited();
    const first = await repo.receiveAnswers(brew.id, invite.id, [answer('1', 'ゆい', 100, undefined, '初め')]);
    await repo.renamePerson(first.tastes[0].personId, '結衣');
    await repo.receiveAnswers(brew.id, invite.id, [answer('1', 'ゆいか', 200, { strength: 0, bias: 0 })]);
    expect(await shown(brew.id)).toEqual([['結衣', 0, 0, '']]);
    expect(await repo.listPeople()).toHaveLength(2);
  });

  it('別の端末から同じ名前が届いたら、番号を付けた別の人にして、どちらも残す', async () => {
    const brew = await invited();
    await repo.receiveAnswers(brew.id, invite.id, [answer('1', 'ゆい', 100)]);
    await repo.receiveAnswers(brew.id, invite.id, [answer('1', 'ゆい', 100), answer('2', 'ゆい', 200, { strength: 0, bias: 0 }), answer('3', 'ゆい', 300, { strength: -1, bias: 0 })]);
    expect(await shown(brew.id)).toEqual([['ゆい', 1, -1, ''], ['ゆい 2', 0, 0, ''], ['ゆい 3', -1, 0, '']]);
  });

  it('自分と同じ名前の回答は、自分が未記録でも、番号を付けた別の人にする。名前を決めていない自分の名前は「自分」', async () => {
    const brew = await invited();
    await repo.receiveAnswers(brew.id, invite.id, [answer('1', 'ゆう', 100)]);
    expect(await shown(brew.id)).toEqual([['ゆう 2', 1, -1, '']]);
    const other = await invited([own({ strength: 0, bias: 0 })]);
    await repo.renamePerson(SELF_ID, '');
    await repo.receiveAnswers(other.id, invite.id, [answer('1', '自分', 100), answer('2', 'ゆう', 200)]);
    expect(await shown(other.id)).toEqual([['', 0, 0, ''], ['自分 2', 1, -1, ''], ['ゆう', 1, -1, '']]);
  });

  it('取り込んだ回答は二度入れず、手で直した味わいも、取り除いた人も、書き直されるまでそのままにする', async () => {
    const brew = await invited();
    const answers = [answer('1', 'ゆい', 100), answer('2', 'はるか', 200)];
    const saved = await repo.receiveAnswers(brew.id, invite.id, answers);
    const [yui, haruka] = saved.tastes;
    const edited = await repo.updateBrew(brew.id, { ...editOf(saved), tastes: [{ personId: yui.personId, taste: { strength: -1, bias: -1 } }, { personId: haruka.personId, taste: null }] });
    expect(await repo.receiveAnswers(brew.id, invite.id, answers)).toEqual(edited);
    await repo.receiveAnswers(brew.id, invite.id, [answers[0], answer('2', 'はるか', 300, { strength: 0, bias: 0 })]);
    expect(await shown(brew.id)).toEqual([['ゆい', -1, -1, ''], ['はるか', 0, 0, '']]);
  });

  it('手で直しても届いたメモは残る', async () => {
    const brew = await invited();
    const saved = await repo.receiveAnswers(brew.id, invite.id, [answer('1', 'ゆい', 100, undefined, '香りがいい')]);
    await repo.updateBrew(brew.id, { ...editOf(saved), tastes: [{ personId: saved.tastes[0].personId, taste: { strength: 0, bias: 0 } }] });
    expect(await shown(brew.id)).toEqual([['ゆい', 0, 0, '香りがいい']]);
  });

  it.each([
    ['味わいが範囲の外', answer('2', 'はるか', 200, { strength: 2, bias: 0 }), 'Taste'],
    ['メモが 501 文字', answer('2', 'はるか', 200, undefined, '😀'.repeat(501)), 'notes'],
    ['名前が空', answer('2', ' ', 200), 'CHECK'],
  ])('1 つでも誤りがあれば（%s）例外で、何も変えない', async (_, broken, message) => {
    const brew = await invited();
    const people = await repo.listPeople();
    await expect(repo.receiveAnswers(brew.id, invite.id, [answer('1', 'ゆい', 100), broken])).rejects.toThrow(message);
    expect(await repo.getBrew(brew.id)).toEqual(brew);
    expect(await repo.listPeople()).toEqual(people);
  });

  it('メモは 500 文字（コードポイント）まで入り、回答がなければ何も変えない', async () => {
    const brew = await invited();
    expect(await repo.receiveAnswers(brew.id, invite.id, [])).toEqual(brew);
    const saved = await repo.receiveAnswers(brew.id, invite.id, [answer('1', 'ゆい', 100, undefined, '😀'.repeat(500))]);
    expect(saved.tastes[0].notes).toBe('😀'.repeat(500));
  });

  it('招待が替わっていれば例外で、何も変えない', async () => {
    const brew = await invited();
    await expect(repo.receiveAnswers(brew.id, 'b'.repeat(64), [answer('1', 'ゆい', 100)])).rejects.toThrow('Invite');
    expect(await repo.getBrew(brew.id)).toEqual(brew);
  });
});

describe('操作の順番', () => {
  it('同時に呼んでも 1 つずつ順に行い、失敗した操作のあとも続ける', async () => {
    const inOrder = createQueue();
    const brew = await repo.createBrew(brewOf(null, 1));
    const update = (notes: string, strength: number) => inOrder(() => repo.updateBrew(brew.id, { ...editOf(brew), notes, tastes: [own({ strength, bias: 0 })] }));
    const results = await Promise.allSettled([update('1', 0), update('2', 5), update('3', 1), inOrder(() => repo.getBrew(brew.id))]);
    expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'rejected', 'fulfilled', 'fulfilled']);
    expect(results[3]).toMatchObject({ value: { notes: '3', tastes: [own({ strength: 1, bias: 0 })] } });
  });
});

describe('timer session', () => {
  it('保存・復元・上書き・消去ができる', async () => {
    const b = await repo.createBean(bean);
    expect(await repo.loadTimerSession()).toBeNull();
    const session = {
      beanId: b.id,
      startedAt: 1000,
      beanWeight: 15,
      waterWeight: null,
      grind: null,
      waterTemp: null,
      pours: [{ start: 0, end: null, water: null }],
    };
    await repo.saveTimerSession(session);
    expect(await repo.loadTimerSession()).toEqual(session);
    const next = { ...session, beanId: null, pours: [{ start: 0, end: 20, water: null }] };
    await repo.saveTimerSession(next);
    expect(await repo.loadTimerSession()).toEqual(next);
    await repo.clearTimerSession();
    expect(await repo.loadTimerSession()).toBeNull();
  });
});

describe('すべての消去', () => {
  const session = { beanId: null, startedAt: 1000, beanWeight: null, waterWeight: null, grind: null, waterTemp: null, pours: [{ start: 0, end: null, water: null }] };

  async function fill(target: Repository) {
    const b = await target.createBean(bean);
    const friend = await target.createPerson('ゆい');
    await target.renamePerson(SELF_ID, 'ゆう');
    const brew = await target.createBrew(brewOf(b.id, 1000));
    await target.updateBrew(brew.id, { ...editOf(brew), tastes: [own({ strength: 0, bias: 1 }), { personId: friend.id, taste: { strength: 1, bias: 0 } }] });
    await target.createBrew(brewOf(null, 2000));
    await target.saveTimerSession({ ...session, beanId: b.id });
  }

  it('豆・抽出・人・計測中の状態が空になり、名前のない自分だけが残る。版と番号の採番は残る', async () => {
    const db = await createTestDb();
    const target = createRepository(db);
    await fill(target);
    await target.clearAll();
    expect(await target.listBeans()).toEqual([]);
    expect(await target.listBrews()).toEqual([]);
    expect(await target.listPeople()).toEqual([{ id: SELF_ID, name: '', counts: [] }]);
    expect(await target.loadTimerSession()).toBeNull();
    expect(await db.all<{ user_version: number }>('PRAGMA user_version')).toEqual([{ user_version: 4 }]);
    const next = await target.createBean(bean);
    expect(next.id).toBe(2);
  });

  it('途中で失敗したら例外になり、何も消えない', async () => {
    const db = await createTestDb();
    const broken: Db = {
      ...db,
      run: async (sql, params) => {
        if (sql === 'DELETE FROM timer_session') throw new Error('書き込めません');
        return db.run(sql, params);
      },
    };
    const target = createRepository(broken);
    await fill(target);
    const all = async () => ({ beans: await target.listBeans(), brews: await target.listBrews(), people: await target.listPeople(), session: await target.loadTimerSession() });
    const before = await all();
    await expect(target.clearAll()).rejects.toThrow('書き込めません');
    expect(await all()).toEqual(before);
    expect(before.beans).toHaveLength(1);
    expect(before.brews).toHaveLength(2);
    expect(before.people).toHaveLength(2);
    expect(before.session).not.toBeNull();
  });
});
