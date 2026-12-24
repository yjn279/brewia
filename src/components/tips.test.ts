const mockItems = new Map<string, string>();
const mockStorage = {
  getItemAsync: jest.fn(async (key: string) => mockItems.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => { mockItems.set(key, value); }),
  removeItemAsync: jest.fn(async (key: string) => mockItems.delete(key)),
};
jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: mockStorage }));

type Tips = typeof import('./tips');

// アプリを開き直す。端末に残した印だけが次へ残る。
function launch() {
  jest.resetModules();
  return jest.requireActual<Tips>('./tips');
}
const all = ['number', 'pourEnd', 'pourStart', 'taste', 'apply'] as const;
const leftOf = (tips: Tips) => all.filter(tips.isTipLeft);

beforeEach(() => { mockItems.clear(); });

describe('吹き出しの印', () => {
  it('タイマーを読み込むまでは、1 つも出さない', () => {
    expect(leftOf(launch())).toEqual([]);
  });
  it('初めて使う人にはすべてを出し、豆か記録がすでにある人には初めから出さない', async () => {
    const beginner = launch();
    await beginner.loadTips(true);
    expect(leftOf(beginner)).toEqual(all);
    mockItems.clear();
    const experienced = launch();
    await experienced.loadTips(false);
    expect(leftOf(experienced)).toEqual([]);
    expect(mockItems.get('tips')).toBe('[]');
  });
  it('一度決めたら、豆や記録が増えても減っても、決め直さない', async () => {
    const first = launch();
    await first.loadTips(true);
    await first.loadTips(false);
    expect(leftOf(first)).toEqual(all);
    const second = launch();
    await second.loadTips(false);
    expect(leftOf(second)).toEqual(all);
  });
  it('できた操作か閉じた吹き出しは、開き直しても二度と出ない', async () => {
    const first = launch();
    await first.loadTips(true);
    first.finishTip('number');
    first.finishTip('taste');
    first.finishTip('taste');
    expect(leftOf(first)).toEqual(['pourEnd', 'pourStart', 'apply']);
    const second = launch();
    await second.loadTips(true);
    expect(leftOf(second)).toEqual(['pourEnd', 'pourStart', 'apply']);
  });
  it('「使い方」で、すべてをもう一度出す', async () => {
    const tips = launch();
    await tips.loadTips(false);
    tips.resetTips();
    expect(leftOf(tips)).toEqual(all);
    expect(JSON.parse(mockItems.get('tips')!)).toEqual(all);
  });
  it('すべてのデータを消すと、次の読み込みで決め直す', async () => {
    const tips = launch();
    await tips.loadTips(false);
    await tips.forgetTips();
    expect(leftOf(tips)).toEqual([]);
    expect(mockItems.has('tips')).toBe(false);
    await tips.loadTips(true);
    expect(leftOf(tips)).toEqual(all);
  });
  it('印を読めなければ決めずに、次に読めたときに決める', async () => {
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
    const tips = launch();
    mockStorage.getItemAsync.mockRejectedValueOnce(new Error('読めません'));
    await tips.loadTips(true);
    expect(leftOf(tips)).toEqual([]);
    expect(mockItems.has('tips')).toBe(false);
    expect(logged).toHaveBeenCalledTimes(1);
    logged.mockRestore();
    await tips.loadTips(true);
    expect(leftOf(tips)).toEqual(all);
  });
  it('印を消せなければ、その失敗を伝え、いまの印を変えない', async () => {
    const tips = launch();
    await tips.loadTips(true);
    mockStorage.removeItemAsync.mockRejectedValueOnce(new Error('消せません'));
    await expect(tips.forgetTips()).rejects.toThrow('消せません');
    expect(leftOf(tips)).toEqual(all);
  });
});
