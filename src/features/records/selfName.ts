// 自分の名前。端末の中に 1 つだけ置き、すべての記録の飲んだ人の並びに同じ名前で出る。決めていないときは null で、「自分」と出る。
const KEY = 'selfName';

type NameStorage = {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
  removeItemAsync: (key: string) => Promise<boolean>;
};

export const selfLabel = (name: string | null) => name ?? '自分';

export function readSelfName(storage: NameStorage): Promise<string | null> {
  return storage.getItemAsync(KEY);
}

// 前後の空白を除いて置き、空なら消して「自分」に戻す。置いた名前を返す。
export async function writeSelfName(storage: NameStorage, input: string): Promise<string | null> {
  const name = input.trim();
  if (name === '') {
    await storage.removeItemAsync(KEY);
    return null;
  }
  await storage.setItemAsync(KEY, name);
  return name;
}
