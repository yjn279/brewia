const mockItems = new Map<string, string>();
const mockStorage = {
  getItemAsync: jest.fn(async (key: string) => mockItems.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => { mockItems.set(key, value); }),
  removeItemAsync: jest.fn(async (key: string) => mockItems.delete(key)),
};
jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: mockStorage }));

type Tips = typeof import('./tips');
type TipId = import('./tips').TipId;

// アプリを開き直す。端末に残した印だけが次へ残る。
function launch() {
  jest.resetModules();
  return jest.requireActual<Tips>('./tips');
}
const some = ['number', 'dial', 'taste', 'photo', 'filter'] as const;
const leftOf = (tips: Tips) => some.filter(tips.isTipLeft);
const stored = (key: string) => { const value = mockItems.get(key); return value === undefined ? null : JSON.parse(value); };

beforeEach(() => { mockItems.clear(); });

describe('もう出さない吹き出し', () => {
  it('タイマーを読み込むまでは、1 つも出さない', () => {
    expect(leftOf(launch())).toEqual([]);
  });
  it('初めて使う人にはすべてを出し、もう知っている操作がある人には、それだけを初めから出さない', async () => {
    const beginner = launch();
    await beginner.loadTips([]);
    expect(leftOf(beginner)).toEqual(some);
    mockItems.clear();
    const experienced = launch();
    await experienced.loadTips(experienced.BASICS);
    expect(leftOf(experienced)).toEqual(['photo', 'filter']);
    expect(stored('doneTips')).toEqual(experienced.BASICS);
  });
  it('一度決めたら、豆や記録が増えても減っても、決め直さない', async () => {
    const first = launch();
    await first.loadTips([]);
    await first.loadTips(['number']);
    expect(leftOf(first)).toEqual(some);
    const second = launch();
    await second.loadTips(['number']);
    expect(leftOf(second)).toEqual(some);
  });
  it('前の形で、まだ出すことになっていた吹き出しは、知っているはずの操作でも引き続き出す', async () => {
    mockItems.set('tips', '["taste"]');
    const tips = launch();
    await tips.loadTips(['number', 'dial', 'taste']);
    expect(leftOf(tips)).toEqual(['taste', 'photo', 'filter']);
    expect([...mockItems.keys()]).toEqual(['doneTips']);
  });
  it('前の形で済ませていた吹き出しは、豆も記録もまだない人にも出さない', async () => {
    mockItems.set('tips', '["taste","apply"]');
    const tips = launch();
    await tips.loadTips([]);
    expect(leftOf(tips)).toEqual(['dial', 'taste', 'photo', 'filter']);
    expect(stored('doneTips')).toEqual(['number', 'pourEnd', 'pourStart']);
  });
  it('できた操作か閉じた吹き出しは、開き直しても二度と出ない', async () => {
    const first = launch();
    await first.loadTips([]);
    first.finishTip('number');
    first.finishTip('taste');
    first.finishTip('taste');
    expect(leftOf(first)).toEqual(['dial', 'photo', 'filter']);
    expect(stored('doneTips')).toEqual(['number', 'taste']);
    const second = launch();
    await second.loadTips([]);
    expect(leftOf(second)).toEqual(['dial', 'photo', 'filter']);
  });
  it('「使い方」で、すべてをもう一度出す', async () => {
    const tips = launch();
    await tips.loadTips(some);
    tips.resetTips();
    expect(leftOf(tips)).toEqual(some);
    expect(stored('doneTips')).toEqual([]);
  });
  it('印を読めなければ決めずに、次に読めたときに決める', async () => {
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
    const tips = launch();
    mockStorage.getItemAsync.mockRejectedValueOnce(new Error('読めません'));
    await tips.loadTips([]);
    expect(leftOf(tips)).toEqual([]);
    expect(mockItems.size).toBe(0);
    expect(logged).toHaveBeenCalledTimes(1);
    logged.mockRestore();
    await tips.loadTips([]);
    expect(leftOf(tips)).toEqual(some);
  });
});

describe('1 度に出す 1 つ', () => {
  it('いまの画面に当てはまるもののうち、優先の順でまだできていない最初の 1 つを出し、できると次に替わる', async () => {
    const tips = launch();
    await tips.loadTips([]);
    const seen: (TipId | null)[] = [];
    const releases = ([null, 'start', 'people', 'number'] as const).map((id) => tips.wantTip(id, (current) => seen.push(current)));
    expect(seen.at(-1)).toBe('number');
    const cover = tips.wantTip('photo', () => {});
    expect(seen.at(-1)).toBe('photo');
    cover();
    expect(seen.at(-1)).toBe('number');
    const list = tips.wantTip('addBean', () => {});
    expect(seen.at(-1)).toBe('addBean');
    list();
    expect(seen.at(-1)).toBe('number');
    tips.finishTip('number');
    expect(seen.at(-1)).toBe('start');
    releases[1]();
    expect(seen.at(-1)).toBe('people');
    tips.finishTip('people');
    expect(seen.at(-1)).toBeNull();
    tips.resetTips();
    expect(seen.at(-1)).toBe('number');
  });
  it('下から出る面が開いている間は、その面より後ろのものを出さない', async () => {
    const tips = launch();
    await tips.loadTips([]);
    const seen: (TipId | null)[] = [];
    tips.wantTip('number', (current) => seen.push(current));
    const sheet = tips.coverTips(1);
    expect(seen.at(-1)).toBeNull();
    const release = tips.wantTip('filter', () => {}, 1);
    expect(seen.at(-1)).toBe('filter');
    const above = tips.coverTips(2);
    expect(seen.at(-1)).toBeNull();
    above();
    expect(seen.at(-1)).toBe('filter');
    release();
    expect(seen.at(-1)).toBeNull();
    sheet();
    expect(seen.at(-1)).toBe('number');
  });
});
