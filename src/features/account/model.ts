import type { Provider, SyncStatus } from '@/db';

/** 通信に失敗したときの、次にすること。 */
export const CHECK_CONNECTION = '通信の状態を確かめて、もう一度押してください。';

export const PROVIDER_NAMES: Record<Provider, string> = { apple: 'Apple', google: 'Google' };
/** ログインの相手を、画面に並べる順。 */
export const PROVIDERS = Object.keys(PROVIDER_NAMES) as Provider[];

/** 紐付いている相手の名前。 */
export const linkedText = ({ links }: SyncStatus): string => PROVIDERS.filter((provider) => links.includes(provider)).map((provider) => PROVIDER_NAMES[provider]).join('、');

/** アカウントを削除すると、何が消えて何が残るか。サーバーに 1 件もない種類は省く。 */
export function deletionText({ beans, brews, presets }: SyncStatus): string {
  const stored = [beans > 0 && `豆 ${beans} 件`, brews > 0 && `記録 ${brews} 件`, presets > 0 && `プリセット ${presets} 件`].filter(Boolean).join('、');
  return `サーバーから、${stored && `${stored}と、`}人の名前をすべて消します。元に戻すことはできません。この iPhone の記録は残ります。`;
}
