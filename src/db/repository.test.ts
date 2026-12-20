import { createTestDb } from './testing';
import { createRepository, type Repository } from './repository';
import type { BeanInput, NewBrew } from '../domain/types';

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

const brewOf = (beanId: number, startedAt: number): NewBrew => ({
  beanId,
  startedAt,
  durationSec: 150,
  beanWeight: 15,
  waterWeight: 250,
  grind: null,
  waterTemp: 92,
  pours: [{ time: 30, water: 50 }],
  laps: [{ number: 1, seconds: 30, water: 50 }],
  notes: '',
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

  it('必須項目・価格・選択肢が不正なら例外', async () => {
    await expect(repo.createBean({ ...bean, name: ' ' })).rejects.toThrow();
    await expect(repo.createBean({ ...bean, roaster: '' })).rejects.toThrow();
    await expect(repo.createBean({ ...bean, priceJpy: -1 })).rejects.toThrow();
    await expect(repo.createBean({ ...bean, priceJpy: 1.5 })).rejects.toThrow();
    await expect(repo.updateBean(999, bean)).rejects.toThrow();
  });

  it('豆を削除するとその豆の抽出も消え、他の豆の抽出は残る', async () => {
    const a = await repo.createBean(bean);
    const b = await repo.createBean({ ...bean, name: '別の豆' });
    await repo.createBrew(brewOf(a.id, 1));
    const kept = await repo.createBrew(brewOf(b.id, 2));
    await repo.deleteBean(a.id);
    expect(await repo.getBean(a.id)).toBeNull();
    expect(await repo.listBrews()).toEqual([kept]);
    await expect(repo.deleteBean(a.id)).rejects.toThrow();
  });
});

describe('brews', () => {
  it('作成すると味わいは null で、ラップと注湯の手順が復元される', async () => {
    const b = await repo.createBean(bean);
    const brew = await repo.createBrew(brewOf(b.id, 1));
    expect(brew.taste).toBeNull();
    expect(brew.grind).toBeNull();
    expect(brew.laps).toEqual([{ number: 1, seconds: 30, water: 50 }]);
    expect(brew.pours).toEqual([{ time: 30, water: 50 }]);
    expect(brew.durationSec).toBe(150);
  });

  it('存在しない豆の抽出は作れない', async () => {
    await expect(repo.createBrew(brewOf(999, 1))).rejects.toThrow();
  });

  it('味わい 0 と未記録 null を区別し、消去で未記録に戻る', async () => {
    const b = await repo.createBean(bean);
    const brew = await repo.createBrew(brewOf(b.id, 1));
    const zero = await repo.setBrewTaste(brew.id, { strength: 0, bias: 0 });
    expect(zero.taste).toEqual({ strength: 0, bias: 0 });
    const changed = await repo.setBrewTaste(brew.id, { strength: 1, bias: -1 });
    expect(changed.taste).toEqual({ strength: 1, bias: -1 });
    expect((await repo.clearBrewTaste(brew.id)).taste).toBeNull();
  });

  it('−1〜+1 以外・非整数の味わいは例外', async () => {
    const b = await repo.createBean(bean);
    const brew = await repo.createBrew(brewOf(b.id, 1));
    await expect(repo.setBrewTaste(brew.id, { strength: 2, bias: 0 })).rejects.toThrow();
    await expect(repo.setBrewTaste(brew.id, { strength: 0, bias: -2 })).rejects.toThrow();
    await expect(repo.setBrewTaste(brew.id, { strength: 0, bias: 0.5 })).rejects.toThrow();
    await expect(repo.setBrewTaste(999, { strength: 0, bias: 0 })).rejects.toThrow();
  });

  it.each([[2, 0], [-2, 0], [0, 2], [0, -2]])('保存先の列も −1〜+1 以外を拒否する: 濃さ %s、偏り %s', async (strength, bias) => {
    const db = await createTestDb();
    const direct = createRepository(db);
    const b = await direct.createBean(bean);
    const brew = await direct.createBrew(brewOf(b.id, 1));
    await expect(db.run('UPDATE brews SET taste_strength = ?, taste_bias = ? WHERE id = ?', [strength, bias, brew.id])).rejects.toThrow();
  });

  it('条件とメモを更新できる（味わいは変わらない）', async () => {
    const b = await repo.createBean(bean);
    const brew = await repo.createBrew(brewOf(b.id, 1));
    await repo.setBrewTaste(brew.id, { strength: 1, bias: 1 });
    const updated = await repo.updateBrew(brew.id, {
      beanWeight: 16,
      waterWeight: 260,
      grind: 12,
      waterTemp: null,
      pours: [],
      notes: 'メモ',
    });
    expect(updated).toMatchObject({ beanWeight: 16, grind: 12, waterTemp: null, notes: 'メモ' });
    expect(updated.taste).toEqual({ strength: 1, bias: 1 });
    await expect(repo.updateBrew(brew.id, { ...updated, beanWeight: 0 })).rejects.toThrow();
  });

  it('一覧は新しい順で、豆ごとに絞れる。削除もできる', async () => {
    const a = await repo.createBean(bean);
    const b = await repo.createBean({ ...bean, name: 'B' });
    const old = await repo.createBrew(brewOf(a.id, 1));
    const other = await repo.createBrew(brewOf(b.id, 2));
    const recent = await repo.createBrew(brewOf(a.id, 3));
    expect((await repo.listBrews()).map((x) => x.id)).toEqual([recent.id, other.id, old.id]);
    expect((await repo.listBrewsByBean(a.id)).map((x) => x.id)).toEqual([recent.id, old.id]);
    await repo.deleteBrew(recent.id);
    expect(await repo.getBrew(recent.id)).toBeNull();
    await expect(repo.deleteBrew(recent.id)).rejects.toThrow();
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
      waterWeight: 250,
      grind: null,
      waterTemp: null,
      pours: [],
      laps: [],
    };
    await repo.saveTimerSession(session);
    expect(await repo.loadTimerSession()).toEqual(session);
    const next = { ...session, laps: [{ number: 1, seconds: 20, water: null }] };
    await repo.saveTimerSession(next);
    expect(await repo.loadTimerSession()).toEqual(next);
    await repo.clearTimerSession();
    expect(await repo.loadTimerSession()).toBeNull();
  });
});
