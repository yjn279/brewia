import type { Gear } from '@/domain/types';
import { ALL_GEAR } from '@/logic/defaults';

const mockItems = new Map<string, string>();
const mockStorage = {
  getItemAsync: jest.fn(async (key: string) => mockItems.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => { mockItems.set(key, value); }),
};
jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: mockStorage }));

// アプリを開き直す。端末に残した答えだけが次へ残る。
function launch() {
  jest.resetModules();
  return jest.requireActual<typeof import('./gear')>('./gear');
}
const grinderOnly: Gear = { grinder: true, thermometer: false };
const stored = () => Object.fromEntries([...mockItems].map(([key, value]) => [key, JSON.parse(value)]));

beforeEach(() => { mockItems.clear(); });

describe('持っている道具の答え', () => {
  it('答えがなければ、両方を持っているとみなし、端末には残さない', async () => {
    expect(await launch().loadGear()).toEqual(ALL_GEAR);
    expect(stored()).toEqual({});
  });
  it('答えは、開き直しても残る', async () => {
    const first = launch();
    await first.loadGear();
    await first.saveGear(grinderOnly);
    expect(first.currentGear()).toEqual(grinderOnly);
    expect(stored()).toEqual({ gear: grinderOnly });
    expect(await launch().loadGear()).toEqual(grinderOnly);
  });
  it('端末に残せなければ例外で、前の答えのまま', async () => {
    const gear = launch();
    await gear.loadGear();
    mockStorage.setItemAsync.mockRejectedValueOnce(new Error('残せません'));
    await expect(gear.saveGear(grinderOnly)).rejects.toThrow('残せません');
    expect(gear.currentGear()).toEqual(ALL_GEAR);
  });
  it('端末から読めなければ例外で、次に読めたときに決める', async () => {
    mockItems.set('gear', JSON.stringify(grinderOnly));
    const gear = launch();
    mockStorage.getItemAsync.mockRejectedValueOnce(new Error('読めません'));
    await expect(gear.loadGear()).rejects.toThrow('読めません');
    expect(await gear.loadGear()).toEqual(grinderOnly);
  });
});
