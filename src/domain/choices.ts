// 保存値は安定した識別子（id）、画面の表示は日本語（label）。
export const COUNTRIES = [
  { id: 'brazil', label: 'ブラジル' },
  { id: 'burundi', label: 'ブルンジ' },
  { id: 'colombia', label: 'コロンビア' },
  { id: 'costa_rica', label: 'コスタリカ' },
  { id: 'el_salvador', label: 'エルサルバドル' },
  { id: 'ethiopia', label: 'エチオピア' },
  { id: 'guatemala', label: 'グアテマラ' },
  { id: 'honduras', label: 'ホンジュラス' },
  { id: 'indonesia', label: 'インドネシア' },
  { id: 'jamaica', label: 'ジャマイカ' },
  { id: 'kenya', label: 'ケニア' },
  { id: 'nicaragua', label: 'ニカラグア' },
  { id: 'panama', label: 'パナマ' },
  { id: 'papua_new_guinea', label: 'パプアニューギニア' },
  { id: 'rwanda', label: 'ルワンダ' },
  { id: 'tanzania', label: 'タンザニア' },
  { id: 'vietnam', label: 'ベトナム' },
  { id: 'yemen', label: 'イエメン' },
  { id: 'blended', label: 'ブレンド' },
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

type Choice = { readonly id: string; readonly label: string }

function labelOf(choices: readonly Choice[], id: string): string {
  const found = choices.find((choice) => choice.id === id);
  if (!found) throw new Error(`Unknown choice id: ${id}`);
  return found.label;
}

export const countryLabel = (id: CountryId): string => labelOf(COUNTRIES, id);
export const roastLabel = (id: RoastId): string => labelOf(ROASTS, id);
export const processLabel = (id: ProcessId): string => labelOf(PROCESSES, id);

export const isCountryId = (value: string): value is CountryId =>
  COUNTRIES.some((choice) => choice.id === value);
export const isRoastId = (value: string): value is RoastId =>
  ROASTS.some((choice) => choice.id === value);
export const isProcessId = (value: string): value is ProcessId =>
  PROCESSES.some((choice) => choice.id === value);
