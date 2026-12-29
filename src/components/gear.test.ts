import type * as GearModule from './gear';

const mockStored = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  getItemAsync: async (key: string) => mockStored.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => { mockStored.set(key, value); },
  removeItemAsync: async (key: string) => { mockStored.delete(key); },
}));

// アプリを開き直すと、端末の中身だけが残る。
const relaunch = (): typeof GearModule => {
  jest.resetModules();
  return jest.requireActual<typeof GearModule>('./gear');
};

describe('器具の答え', () => {
  beforeEach(() => mockStored.clear());

  it('これまでの利用者かは、豆・記録・計測中の状態だけで決める', () => {
    const { hasHistory } = relaunch();
    const none = { beans: [], brews: [], session: null };
    expect(hasHistory(none)).toBe(false);
    // 初回の案内が入れたプリセットは、答えを残す前に終了していても数えない。
    expect(hasHistory({ ...none, presets: [{}] } as typeof none)).toBe(false);
    for (const data of [{ beans: [{}] }, { brews: [{}] }, { session: {} }]) expect(hasHistory({ ...none, ...data })).toBe(true);
  });

  it('データのない人は未回答で、答えは残さない', async () => {
    const gear = relaunch();
    await gear.loadGear(() => false);
    expect(mockStored.size).toBe(0);
    expect(gear.lacksGrinder()).toBe(false);
  });

  it('答えのないまま使っていた人は、両方を持っているとする', async () => {
    await relaunch().loadGear(async () => true);
    expect(JSON.parse(mockStored.get('gear')!)).toEqual({ grinder: true, thermometer: true });
  });

  it('答えは開き直しても残り、データがあるかは調べない', async () => {
    await relaunch().saveGear({ grinder: false, thermometer: true });
    const gear = relaunch();
    const hasData = jest.fn(() => true);
    await gear.loadGear(hasData);
    expect(hasData).not.toHaveBeenCalled();
    expect(gear.lacksGrinder()).toBe(true);
  });

  it('データを調べられなければ、答えを決めずに失敗し、次に読める', async () => {
    const gear = relaunch();
    await expect(gear.loadGear(async () => { throw new Error('読めません'); })).rejects.toThrow('読めません');
    expect(mockStored.size).toBe(0);
    await gear.loadGear(() => true);
    expect(mockStored.has('gear')).toBe(true);
  });

  it('消去は端末の答えを先に消し、案内に戻るまでは答えのまま', async () => {
    const gear = relaunch();
    await gear.saveGear({ grinder: false, thermometer: false });
    await gear.forgetGear();
    expect(mockStored.size).toBe(0);
    expect(gear.lacksGrinder()).toBe(true);
    gear.askGear();
    expect(gear.lacksGrinder()).toBe(false);
  });
});
