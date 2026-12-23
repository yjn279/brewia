import type { Bean, Brew } from '@/domain/types';

// 案内を終えた印。端末の中に 1 つだけ置き、すべてのデータの消去で消す。
const KEY = 'guideDone';

type MarkStorage = {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
  removeItemAsync: (key: string) => Promise<boolean>;
};
type Data = { listBeans: () => Promise<Bean[]>; listBrews: () => Promise<Brew[]> };

export const markGuideDone = (storage: MarkStorage) => storage.setItemAsync(KEY, 'true');
export const clearGuideDone = (storage: MarkStorage) => storage.removeItemAsync(KEY);

// 起動したときに案内から始めるか。豆も記録もなく、案内を終えたことがないとき。
export async function startsWithGuide(storage: MarkStorage, data: Data): Promise<boolean> {
  const [done, beans, brews] = await Promise.all([storage.getItemAsync(KEY), data.listBeans(), data.listBrews()]);
  return done === null && beans.length === 0 && brews.length === 0;
}
