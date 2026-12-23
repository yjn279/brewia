import type { Bean, Brew } from '@/domain/types';
import { clearGuideDone, markGuideDone, startsWithGuide } from './done';

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItemAsync: async (key: string) => items.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => { items.set(key, value); },
    removeItemAsync: async (key: string) => items.delete(key),
  };
}
const data = (beans: number, brews: number) => ({
  listBeans: async () => Array.from({ length: beans }, () => ({}) as Bean),
  listBrews: async () => Array.from({ length: brews }, () => ({}) as Brew),
});

describe('案内から始めるか', () => {
  it('豆も記録もない初回だけ、案内から始める', async () => {
    expect(await startsWithGuide(memoryStorage(), data(0, 0))).toBe(true);
    expect(await startsWithGuide(memoryStorage(), data(1, 0))).toBe(false);
    expect(await startsWithGuide(memoryStorage(), data(0, 1))).toBe(false);
  });
  it('一度終えたら出さず、終えた印を消すとまた出す', async () => {
    const storage = memoryStorage();
    await markGuideDone(storage);
    expect(await startsWithGuide(storage, data(0, 0))).toBe(false);
    await clearGuideDone(storage);
    expect(await startsWithGuide(storage, data(0, 0))).toBe(true);
  });
  it('データを読めなければ、その失敗を伝える', async () => {
    const failing = { ...data(0, 0), listBrews: async () => { throw new Error('読めません'); } };
    await expect(startsWithGuide(memoryStorage(), failing)).rejects.toThrow('読めません');
  });
});
