import { createRepository } from '@/db/repository';
import { createSync } from '@/db/sync';
import { createTestDb } from '@/db/testing';
import type { Bean, Brew, Gear, TimerSession } from '@/domain/types';
import { answeredGear, prepareTimer, type TimerSnapshot, type TimerState } from '@/features/timer/model';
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

const data = (over: Partial<TimerSnapshot> = {}) => ({ beans: [], brews: [], session: null, ...over });
const bean = {} as Bean;
const brew = (over: Partial<Brew> = {}) => ({ grind: null, waterTemp: null, ...over }) as Brew;
const session = {} as TimerSession;
const loading: TimerState = { status: 'loading' };
const ready = (over: Partial<TimerSnapshot> = {}) => prepareTimer({ presets: [], gear: ALL_GEAR, ...data(over) }, null);
/** タイマーが snapshot を読んで、答えを決める。 */
const decide = (gear: ReturnType<typeof launch>, snapshot: ReturnType<typeof data>, previous: TimerState = loading) => gear.decideGear((saved) => answeredGear(saved, snapshot, previous));

describe('持っている道具の答え', () => {
  it('答えがあれば、データがあってもなくても、その答えを使う', async () => {
    mockItems.set('gear', JSON.stringify(grinderOnly));
    for (const snapshot of [data(), data({ beans: [bean], brews: [brew({ waterTemp: 90 })] })]) expect(await decide(launch(), snapshot)).toEqual(grinderOnly);
  });
  it.each([['豆', data({ beans: [bean] })], ['記録', data({ brews: [brew()] })], ['計測', data({ session })]])('答えがなく、%sがあれば、両方を持っているとして残し、最初のページは出さない', async (_, snapshot) => {
    const gear = launch();
    let written = () => {};
    mockStorage.setItemAsync.mockImplementationOnce(async (key, value) => { await new Promise<void>((resolve) => { written = resolve; }); mockItems.set(key, value); });
    const decided = decide(gear, snapshot);
    await new Promise(setImmediate);
    expect(gear.gearAnswer()).toBeUndefined();
    written();
    expect(await decided).toEqual(ALL_GEAR);
    expect(gear.gearAnswer()).toEqual(ALL_GEAR);
    expect(stored()).toEqual({ gear: ALL_GEAR });
  });
  it('答えも、豆も記録も計測もなければ、最初のページで聞く。答えるまでは残さず、答えは開き直しても残る', async () => {
    const first = launch();
    const decided = decide(first, data());
    expect(first.gearAnswer()).toBeUndefined();
    await decided;
    expect(first.gearAnswer()).toBeNull();
    expect(stored()).toEqual({});
    await first.saveGear(grinderOnly);
    expect(first.gearAnswer()).toEqual(grinderOnly);
    expect(stored()).toEqual({ gear: grinderOnly });
    const second = launch();
    expect(await decide(second, data())).toEqual(grinderOnly);
  });
  it('最初のページが出ているあいだに記録が届くと、ページが閉じ、両方を持っているとして残る', async () => {
    const gear = launch();
    await decide(gear, data());
    expect(gear.gearAnswer()).toBeNull();
    expect(await decide(gear, data({ brews: [brew()] }), ready())).toEqual(ALL_GEAR);
    expect(gear.gearAnswer()).toEqual(ALL_GEAR);
    expect(stored()).toEqual({ gear: ALL_GEAR });
  });
  it('答えたあと、豆も記録もない端末に初めて記録が届いたら、値のある項目の道具だけをオンにする。オフにはせず、次からは変えない', async () => {
    const none = { grinder: false, thermometer: false };
    const arrive = async (answer: Gear, brews: Brew[], previous: TimerState = ready()) => {
      const gear = launch();
      await gear.saveGear(answer);
      const decided = await decide(gear, data({ brews }), previous);
      expect(stored()).toEqual({ gear: decided });
      return decided;
    };
    expect(await arrive(none, [brew(), brew({ grind: 20 }), brew({ waterTemp: 90 })])).toEqual(ALL_GEAR);
    expect(await arrive(none, [brew({ waterTemp: 90 })])).toEqual({ grinder: false, thermometer: true });
    expect(await arrive(none, [brew()])).toEqual(none);
    expect(await arrive(grinderOnly, [brew()])).toEqual(grinderOnly);
    for (const previous of [ready({ brews: [brew()] }), ready({ beans: [bean] }), loading]) expect(await arrive(none, [brew({ grind: 20, waterTemp: 90 })], previous)).toEqual(none);
  });
  it('端末に残せなければ例外で、前の答えのまま', async () => {
    const gear = launch();
    await decide(gear, data());
    mockStorage.setItemAsync.mockRejectedValueOnce(new Error('残せません'));
    await expect(gear.saveGear(grinderOnly)).rejects.toThrow('残せません');
    expect(gear.gearAnswer()).toBeNull();
  });
  it('端末から読めなければ例外で、最初のページも出さず、次に読めたときに決める', async () => {
    mockItems.set('gear', JSON.stringify(grinderOnly));
    const gear = launch();
    mockStorage.getItemAsync.mockRejectedValueOnce(new Error('読めません'));
    await expect(decide(gear, data())).rejects.toThrow('読めません');
    expect(gear.gearAnswer()).toBeUndefined();
    expect(await decide(gear, data())).toEqual(grinderOnly);
  });
  it('同期で送る内容に入らない', async () => {
    const db = await createTestDb();
    const sync = createSync(db);
    await sync.start('google');
    await launch().saveGear(grinderOnly);
    await createRepository(db).createPerson('はるか');
    const sent = JSON.stringify(await sync.nextRequest());
    expect(sent).toContain('はるか');
    expect(sent).not.toMatch(/gear|grinder|thermometer/);
  });
});
