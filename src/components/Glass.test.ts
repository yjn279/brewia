let mockLiquid = true;
let mockApi = true;
jest.mock('expo-glass-effect', () => ({ isLiquidGlassAvailable: () => mockLiquid, isGlassEffectAPIAvailable: () => mockApi }));

// アプリを開き直し、浮かぶ操作が 1 つ出たところ。read は「透明度を下げる」の設定を端末から読んだ結果。
async function launch(read: Promise<boolean>) {
  jest.resetModules();
  const { AccessibilityInfo } = jest.requireActual<typeof import('react-native')>('react-native');
  jest.spyOn(AccessibilityInfo, 'isReduceTransparencyEnabled').mockReturnValue(read);
  const listen = jest.spyOn(AccessibilityInfo, 'addEventListener');
  const { isClear, isGlassOn, watchGlass } = jest.requireActual<typeof import('./Glass')>('./Glass');
  const changed = jest.fn();
  watchGlass(changed);
  const before = isGlassOn();
  await read.catch(() => undefined);
  await Promise.resolve();
  const change = listen.mock.calls.find(([name]) => (name as string) === 'reduceTransparencyChanged')?.[1] as unknown as (enabled: boolean) => void;
  return { isClear, isGlassOn, changed, before, change };
}

afterEach(() => jest.restoreAllMocks());

describe('浮かぶ操作をガラスで描くか', () => {
  it.each([
    [true, true, false, true],
    [true, true, true, false],
    [true, false, false, false],
    [true, false, true, false],
    [false, true, false, false],
    [false, true, true, false],
    [false, false, false, false],
    [false, false, true, false],
  ])('Liquid Glass %s、API %s、透明度を下げる %s なら %s', async (liquid, api, reduced, expected) => {
    [mockLiquid, mockApi] = [liquid, api];
    expect((await launch(Promise.resolve(reduced))).isGlassOn()).toBe(expected);
  });

  it('設定を読むまでは無地で、使っている間の変更にもその場で従う', async () => {
    [mockLiquid, mockApi] = [true, true];
    const { isGlassOn, changed, before, change } = await launch(Promise.resolve(false));
    expect(before).toBe(false);
    expect(isGlassOn()).toBe(true);
    change(true);
    expect(isGlassOn()).toBe(false);
    change(false);
    expect(isGlassOn()).toBe(true);
    expect(changed).toHaveBeenCalledTimes(3);
  });

  it.each([[false, true], [true, false]])('ガラスを使えない端末でも、透明度を下げる %s なら、後ろを透かすかは %s', async (reduced, expected) => {
    [mockLiquid, mockApi] = [false, false];
    expect((await launch(Promise.resolve(reduced))).isClear()).toBe(expected);
  });

  it('設定を読めなければ、エラーを出して無地のままにする', async () => {
    [mockLiquid, mockApi] = [true, true];
    const report = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const cause = new Error('読めない');
    expect((await launch(Promise.reject(cause))).isGlassOn()).toBe(false);
    expect(report).toHaveBeenCalledWith('透明度を下げる設定を読めませんでした。', cause);
  });
});
