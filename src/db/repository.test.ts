import { createTestDb } from './testing';
import type { Db } from './db';
import { createRepository, type Repository } from './repository';
import type { BeanInput, Brew, BrewEdit, NewBrew } from '../domain/types';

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
  taste: brew.taste,
  guests: brew.guests,
});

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
  it('作成すると自分の味わいは null、ゲストは空で、投目が復元される', async () => {
    const b = await repo.createBean(bean);
    const brew = await repo.createBrew(brewOf(b.id, 1));
    expect(brew.taste).toBeNull();
    expect(brew.guests).toEqual([]);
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

  it('味わい 0 と未記録 null を区別し、消去で未記録に戻る', async () => {
    const b = await repo.createBean(bean);
    const brew = await repo.createBrew(brewOf(b.id, 1));
    expect((await repo.updateBrew(brew.id, { ...editOf(brew), taste: { strength: 0, bias: 0 } })).taste).toEqual({ strength: 0, bias: 0 });
    expect((await repo.updateBrew(brew.id, { ...editOf(brew), taste: { strength: 1, bias: -1 } })).taste).toEqual({ strength: 1, bias: -1 });
    expect((await repo.updateBrew(brew.id, { ...editOf(brew), taste: null })).taste).toBeNull();
  });

  it('−1〜+1 以外・非整数の味わいは例外', async () => {
    const b = await repo.createBean(bean);
    const brew = await repo.createBrew(brewOf(b.id, 1));
    for (const taste of [{ strength: 2, bias: 0 }, { strength: 0, bias: -2 }, { strength: 0, bias: 0.5 }]) {
      await expect(repo.updateBrew(brew.id, { ...editOf(brew), taste })).rejects.toThrow();
    }
    await expect(repo.updateBrew(brew.id, { ...editOf(brew), guests: [{ name: 'A', taste: { strength: 0, bias: -2 } }] })).rejects.toThrow();
  });

  it.each([[2, 0], [-2, 0], [0, 2], [0, -2]])('保存先の列も −1〜+1 以外を拒否する: 濃さ %s、偏り %s', async (strength, bias) => {
    const db = await createTestDb();
    const direct = createRepository(db);
    const b = await direct.createBean(bean);
    const brew = await direct.createBrew(brewOf(b.id, 1));
    await expect(db.run('UPDATE brews SET taste_strength = ?, taste_bias = ? WHERE id = ?', [strength, bias, brew.id])).rejects.toThrow();
  });

  it('豆・総抽出時間・条件・投目・メモ・自分とゲストの味わいを 1 回で書き換える', async () => {
    const a = await repo.createBean(bean);
    const b = await repo.createBean({ ...bean, name: 'B' });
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
      taste: { strength: 1, bias: 1 },
      guests: [{ name: '  ゲストA ', taste: { strength: -1, bias: 0 } }],
    });
    expect(updated).toMatchObject({
      id: brew.id, beanId: b.id, beanWeight: 16, grind: 12, waterTemp: null, notes: 'メモ', startedAt: 1, durationSec: 175,
      pours: [{ start: 0, end: 20, water: 60 }, { start: 30, end: 40, water: 260 }],
      taste: { strength: 1, bias: 1 },
      guests: [{ name: 'ゲストA', taste: { strength: -1, bias: 0 } }],
    });
    expect(await repo.getBrew(brew.id)).toEqual(updated);
    expect((await repo.updateBrew(brew.id, { ...editOf(updated), beanId: null })).beanId).toBeNull();
    await expect(repo.updateBrew(999, editOf(updated))).rejects.toThrow();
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
    const taste = { strength: 1, bias: -1 };
    const saved = await direct.updateBrew(brew.id, { ...editOf(stored), taste, notes: 'メモ', guests: [{ name: 'A', taste }] });
    expect(saved).toMatchObject({ pours: broken, taste, notes: 'メモ' });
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

  it.each([
    ['空の名前', [{ name: ' ', taste: { strength: 0, bias: 0 } }]],
    ['重なる名前（前後の空白を除いて）', [{ name: 'A', taste: { strength: 0, bias: 0 } }, { name: ' A', taste: { strength: 1, bias: 0 } }]],
  ])('ゲストの%sを拒否する', async (_, guests) => {
    const brew = await repo.createBrew(brewOf(null, 1));
    await expect(repo.updateBrew(brew.id, { ...editOf(brew), guests })).rejects.toThrow();
  });

  it('過去のゲストの名前を、最近の抽出の順に重なりなく返す', async () => {
    const taste = { strength: 0, bias: 0 };
    expect(await repo.listGuestNames()).toEqual([]);
    const old = await repo.createBrew(brewOf(null, 1));
    const middle = await repo.createBrew(brewOf(null, 2));
    const recent = await repo.createBrew(brewOf(null, 3));
    await repo.updateBrew(old.id, { ...editOf(old), guests: [{ name: 'A', taste }, { name: 'B', taste }] });
    await repo.updateBrew(recent.id, { ...editOf(recent), guests: [{ name: 'C', taste }, { name: 'A', taste }] });
    expect(middle.guests).toEqual([]);
    expect(await repo.listGuestNames()).toEqual(['C', 'A', 'B']);
  });

  it('一覧は新しい順。削除もできる', async () => {
    const a = await repo.createBean(bean);
    const old = await repo.createBrew(brewOf(a.id, 1));
    const other = await repo.createBrew(brewOf(null, 2));
    const recent = await repo.createBrew(brewOf(a.id, 3));
    expect((await repo.listBrews()).map((x) => x.id)).toEqual([recent.id, other.id, old.id]);
    await repo.deleteBrew(recent.id);
    expect(await repo.getBrew(recent.id)).toBeNull();
    await expect(repo.deleteBrew(recent.id)).rejects.toThrow();
  });
});

describe('ゲストの入力を頼む・受け取る', () => {
  const taste = { strength: 1, bias: -1 };
  const share = { id: 'a'.repeat(64), key: 'key-1', expiresAt: 10_000 };
  const nextShare = { id: 'b'.repeat(64), key: 'key-2', expiresAt: 20_000 };
  const A = { name: 'ゲストA', taste: { strength: 0, bias: 0 } };

  async function edited(): Promise<Brew> {
    const b = await repo.createBean(bean);
    const brew = await repo.createBrew(brewOf(b.id, 1));
    return repo.updateBrew(brew.id, { ...editOf(brew), notes: 'メモ', taste, guests: [A] });
  }
  const withoutGuests = (brew: Brew) => ({ ...brew, guests: undefined });

  it('入力を頼むと、ほかの列とほかのゲストを変えず、そのゲストを味わいなし・受け渡し口ありで末尾に保存する', async () => {
    const before = await edited();
    const saved = await repo.shareGuest(before.id, ' ゲストB ', share);
    expect(saved.guests).toEqual([A, { name: 'ゲストB', taste: null, share }]);
    expect(withoutGuests(saved)).toEqual(withoutGuests(before));
    expect(await repo.getBrew(before.id)).toEqual(saved);
  });

  it('待っている人に頼み直すと受け渡し口を置き換え、味わいを持つ人には例外で何も変えない', async () => {
    const before = await edited();
    await repo.shareGuest(before.id, 'ゲストB', share);
    expect((await repo.shareGuest(before.id, 'ゲストB', nextShare)).guests).toEqual([A, { name: 'ゲストB', taste: null, share: nextShare }]);
    const stored = await repo.getBrew(before.id);
    await expect(repo.shareGuest(before.id, 'ゲストA', share)).rejects.toThrow('already has a taste');
    expect(await repo.getBrew(before.id)).toEqual(stored);
  });

  it.each([
    ['id が 64 桁の 16 進でない', { ...share, id: 'abc' }],
    ['鍵が空', { ...share, key: '' }],
    ['期限が正の整数でない', { ...share, expiresAt: 0 }],
  ])('受け渡し口の形の誤り（%s）は例外', async (_, broken) => {
    const before = await edited();
    await expect(repo.shareGuest(before.id, 'ゲストB', broken)).rejects.toThrow();
    expect(await repo.getBrew(before.id)).toEqual(before);
  });

  it('届いた内容を入れると、そのゲストに味わいとメモが入って受け渡し口が消え、ほかは変わらない', async () => {
    const before = await edited();
    await repo.shareGuest(before.id, 'ゲストB', share);
    await repo.shareGuest(before.id, 'ゲストC', nextShare);
    const saved = await repo.receiveGuest(before.id, share.id, { strength: -1, bias: 1 }, '香りがいい');
    expect(saved.guests).toEqual([A, { name: 'ゲストB', taste: { strength: -1, bias: 1 }, notes: '香りがいい' }, { name: 'ゲストC', taste: null, share: nextShare }]);
    expect(withoutGuests(saved)).toEqual(withoutGuests(before));
    expect((await repo.receiveGuest(before.id, nextShare.id, taste, '')).guests[2]).toEqual({ name: 'ゲストC', taste });
  });

  it('一致する受け渡し口がない・味わいが範囲外なら例外で、何も変えない', async () => {
    const before = await edited();
    const shared = await repo.shareGuest(before.id, 'ゲストB', share);
    await expect(repo.receiveGuest(before.id, nextShare.id, taste, '')).rejects.toThrow('not found');
    await expect(repo.receiveGuest(before.id, share.id, { strength: 2, bias: 0 }, '')).rejects.toThrow();
    expect(await repo.getBrew(before.id)).toEqual(shared);
  });

  it('メモは 500 文字（コードポイント）まで保存し、501 文字は例外で何も変えない', async () => {
    const before = await edited();
    const shared = await repo.shareGuest(before.id, 'ゲストB', share);
    await expect(repo.receiveGuest(before.id, share.id, taste, '😀'.repeat(501))).rejects.toThrow('notes');
    expect(await repo.getBrew(before.id)).toEqual(shared);
    expect((await repo.receiveGuest(before.id, share.id, taste, '😀'.repeat(500))).guests[1]).toEqual({ name: 'ゲストB', taste, notes: '😀'.repeat(500) });
  });

  it('まとめての書き換えでも、待っている人の受け渡し口と、届いた人のメモを保つ', async () => {
    const before = await edited();
    await repo.shareGuest(before.id, 'ゲストB', share);
    await repo.shareGuest(before.id, 'ゲストC', nextShare);
    const received = await repo.receiveGuest(before.id, nextShare.id, taste, 'メモ C');
    const saved = await repo.updateBrew(before.id, { ...editOf(received), notes: '書き換え' });
    expect(saved).toMatchObject({ notes: '書き換え', guests: [A, { name: 'ゲストB', taste: null, share }, { name: 'ゲストC', taste, notes: 'メモ C' }] });
  });

  it('受け渡し口のない味わいなしのゲストと、空のメモは書き換えで拒否する', async () => {
    const before = await edited();
    await expect(repo.updateBrew(before.id, { ...editOf(before), guests: [{ name: 'ゲストB', taste: null }] })).rejects.toThrow('must have a share');
    await expect(repo.updateBrew(before.id, { ...editOf(before), guests: [{ ...A, notes: '' }] })).rejects.toThrow('notes');
    expect(await repo.getBrew(before.id)).toEqual(before);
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
    const brew = await target.createBrew(brewOf(b.id, 1000));
    await target.updateBrew(brew.id, { ...editOf(brew), taste: { strength: 0, bias: 1 }, guests: [{ name: 'ゲストA', taste: { strength: 1, bias: 0 } }] });
    await target.createBrew(brewOf(null, 2000));
    await target.saveTimerSession({ ...session, beanId: b.id });
  }

  it('豆・抽出・ゲストの名前・計測中の状態が空になり、版と番号の採番は残る', async () => {
    const db = await createTestDb();
    const target = createRepository(db);
    await fill(target);
    await target.clearAll();
    expect(await target.listBeans()).toEqual([]);
    expect(await target.listBrews()).toEqual([]);
    expect(await target.listGuestNames()).toEqual([]);
    expect(await target.loadTimerSession()).toBeNull();
    expect(await db.all<{ user_version: number }>('PRAGMA user_version')).toEqual([{ user_version: 3 }]);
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
    const before = { beans: await target.listBeans(), brews: await target.listBrews(), session: await target.loadTimerSession() };
    await expect(target.clearAll()).rejects.toThrow('書き込めません');
    expect({ beans: await target.listBeans(), brews: await target.listBrews(), session: await target.loadTimerSession() }).toEqual(before);
    expect(before.beans).toHaveLength(1);
    expect(before.brews).toHaveLength(2);
    expect(before.session).not.toBeNull();
  });
});
