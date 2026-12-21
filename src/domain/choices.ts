// 保存値は安定した識別子（id）、画面の表示は日本語（label）。
// 生産国は国旗の絵文字（flag）を持つ。ブレンドは 1 つの国ではないので国旗を持たない（null）。
// 焙煎度の色は見た目の決まりとして src/theme/tokens.ts の roastColors に置く。
export const COUNTRIES = [
  { id: 'brazil', label: 'ブラジル', flag: '🇧🇷' },
  { id: 'burundi', label: 'ブルンジ', flag: '🇧🇮' },
  { id: 'colombia', label: 'コロンビア', flag: '🇨🇴' },
  { id: 'costa_rica', label: 'コスタリカ', flag: '🇨🇷' },
  { id: 'el_salvador', label: 'エルサルバドル', flag: '🇸🇻' },
  { id: 'ethiopia', label: 'エチオピア', flag: '🇪🇹' },
  { id: 'guatemala', label: 'グアテマラ', flag: '🇬🇹' },
  { id: 'honduras', label: 'ホンジュラス', flag: '🇭🇳' },
  { id: 'indonesia', label: 'インドネシア', flag: '🇮🇩' },
  { id: 'jamaica', label: 'ジャマイカ', flag: '🇯🇲' },
  { id: 'kenya', label: 'ケニア', flag: '🇰🇪' },
  { id: 'nicaragua', label: 'ニカラグア', flag: '🇳🇮' },
  { id: 'panama', label: 'パナマ', flag: '🇵🇦' },
  { id: 'papua_new_guinea', label: 'パプアニューギニア', flag: '🇵🇬' },
  { id: 'rwanda', label: 'ルワンダ', flag: '🇷🇼' },
  { id: 'tanzania', label: 'タンザニア', flag: '🇹🇿' },
  { id: 'vietnam', label: 'ベトナム', flag: '🇻🇳' },
  { id: 'yemen', label: 'イエメン', flag: '🇾🇪' },
  { id: 'blended', label: 'ブレンド', flag: null },
] as const;

export const ROASTS = [
  { id: 'light', label: 'ライト' },
  { id: 'cinnamon', label: 'シナモン' },
  { id: 'medium', label: 'ミディアム' },
  { id: 'high', label: 'ハイ' },
  { id: 'city', label: 'シティ' },
  { id: 'full_city', label: 'フルシティ' },
  { id: 'french', label: 'フレンチ' },
  { id: 'italian', label: 'イタリアン' },
] as const;

export const PROCESSES = [
  { id: 'washed', label: 'ウォッシュド' },
  { id: 'natural', label: 'ナチュラル' },
  { id: 'honey', label: 'ハニー' },
  { id: 'anaerobic', label: 'アナエロビック' },
  { id: 'wet_hulled', label: 'ウェットハル' },
] as const;

export type CountryId = (typeof COUNTRIES)[number]['id']
export type RoastId = (typeof ROASTS)[number]['id']
export type ProcessId = (typeof PROCESSES)[number]['id']

export const isCountryId = (value: string): value is CountryId =>
  COUNTRIES.some((choice) => choice.id === value);
export const isRoastId = (value: string): value is RoastId =>
  ROASTS.some((choice) => choice.id === value);
export const isProcessId = (value: string): value is ProcessId =>
  PROCESSES.some((choice) => choice.id === value);

export function countryOf(id: CountryId) {
  const choice = COUNTRIES.find((candidate) => candidate.id === id);
  if (!choice) throw new RangeError(`生産国 ${id} は選択肢にありません。`);
  return choice;
}
export function roastOf(id: RoastId) {
  const choice = ROASTS.find((candidate) => candidate.id === id);
  if (!choice) throw new RangeError(`焙煎度 ${id} は選択肢にありません。`);
  return choice;
}
