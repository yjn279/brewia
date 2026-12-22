import { readSelfName, selfLabel, writeSelfName } from './selfName';

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItemAsync: async (key: string) => items.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => { items.set(key, value); },
    removeItemAsync: async (key: string) => items.delete(key),
  };
}

describe('自分の名前', () => {
  it('決めていなければ「自分」と出る', async () => {
    const storage = memoryStorage();
    expect(await readSelfName(storage)).toBeNull();
    expect(selfLabel(null)).toBe('自分');
  });
  it('前後の空白を除いて置き、次に読むと同じ名前が出る', async () => {
    const storage = memoryStorage();
    expect(await writeSelfName(storage, '  ゆう ')).toBe('ゆう');
    expect(await readSelfName(storage)).toBe('ゆう');
    expect(selfLabel('ゆう')).toBe('ゆう');
  });
  it('空にすると消えて「自分」に戻る', async () => {
    const storage = memoryStorage();
    await writeSelfName(storage, 'ゆう');
    expect(await writeSelfName(storage, '  ')).toBeNull();
    expect(await readSelfName(storage)).toBeNull();
  });
});
