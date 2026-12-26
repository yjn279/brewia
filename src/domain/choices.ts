// 保存値は安定した識別子（id）、画面の表示は日本語（label）。
// 生産国は、国旗の絵文字（flag）と、選択肢を分ける地域（area）を持ち、地域ごとに五十音順で並べる。ブレンドは虹の旗で、地域を持たず最後に置く。
// 焙煎度は、豆の色の明るさの基準（CIELAB の L*、lightness）を持つ。画面に出す色は、見た目の決まりとして src/theme/tokens.ts の roastColors に置く。
export const COUNTRIES = [
  { id: 'yemen', label: 'イエメン', flag: '🇾🇪', area: 'アフリカ・中東' },
  { id: 'uganda', label: 'ウガンダ', flag: '🇺🇬', area: 'アフリカ・中東' },
  { id: 'ethiopia', label: 'エチオピア', flag: '🇪🇹', area: 'アフリカ・中東' },
  { id: 'kenya', label: 'ケニア', flag: '🇰🇪', area: 'アフリカ・中東' },
  { id: 'dr_congo', label: 'コンゴ民主共和国', flag: '🇨🇩', area: 'アフリカ・中東' },
  { id: 'zambia', label: 'ザンビア', flag: '🇿🇲', area: 'アフリカ・中東' },
  { id: 'tanzania', label: 'タンザニア', flag: '🇹🇿', area: 'アフリカ・中東' },
  { id: 'burundi', label: 'ブルンジ', flag: '🇧🇮', area: 'アフリカ・中東' },
  { id: 'malawi', label: 'マラウイ', flag: '🇲🇼', area: 'アフリカ・中東' },
  { id: 'rwanda', label: 'ルワンダ', flag: '🇷🇼', area: 'アフリカ・中東' },
  { id: 'ecuador', label: 'エクアドル', flag: '🇪🇨', area: '中南米' },
  { id: 'el_salvador', label: 'エルサルバドル', flag: '🇸🇻', area: '中南米' },
  { id: 'cuba', label: 'キューバ', flag: '🇨🇺', area: '中南米' },
  { id: 'guatemala', label: 'グアテマラ', flag: '🇬🇹', area: '中南米' },
  { id: 'costa_rica', label: 'コスタリカ', flag: '🇨🇷', area: '中南米' },
  { id: 'colombia', label: 'コロンビア', flag: '🇨🇴', area: '中南米' },
  { id: 'jamaica', label: 'ジャマイカ', flag: '🇯🇲', area: '中南米' },
  { id: 'dominican_republic', label: 'ドミニカ共和国', flag: '🇩🇴', area: '中南米' },
  { id: 'nicaragua', label: 'ニカラグア', flag: '🇳🇮', area: '中南米' },
  { id: 'panama', label: 'パナマ', flag: '🇵🇦', area: '中南米' },
  { id: 'brazil', label: 'ブラジル', flag: '🇧🇷', area: '中南米' },
  { id: 'peru', label: 'ペルー', flag: '🇵🇪', area: '中南米' },
  { id: 'bolivia', label: 'ボリビア', flag: '🇧🇴', area: '中南米' },
  { id: 'honduras', label: 'ホンジュラス', flag: '🇭🇳', area: '中南米' },
  { id: 'mexico', label: 'メキシコ', flag: '🇲🇽', area: '中南米' },
  { id: 'india', label: 'インド', flag: '🇮🇳', area: 'アジア・太平洋' },
  { id: 'indonesia', label: 'インドネシア', flag: '🇮🇩', area: 'アジア・太平洋' },
  { id: 'thailand', label: 'タイ', flag: '🇹🇭', area: 'アジア・太平洋' },
  { id: 'china', label: '中国', flag: '🇨🇳', area: 'アジア・太平洋' },
  { id: 'papua_new_guinea', label: 'パプアニューギニア', flag: '🇵🇬', area: 'アジア・太平洋' },
  { id: 'hawaii', label: 'ハワイ', flag: '🇺🇸', area: 'アジア・太平洋' },
  { id: 'east_timor', label: '東ティモール', flag: '🇹🇱', area: 'アジア・太平洋' },
  { id: 'vietnam', label: 'ベトナム', flag: '🇻🇳', area: 'アジア・太平洋' },
  { id: 'myanmar', label: 'ミャンマー', flag: '🇲🇲', area: 'アジア・太平洋' },
  { id: 'laos', label: 'ラオス', flag: '🇱🇦', area: 'アジア・太平洋' },
  { id: 'blended', label: 'ブレンド', flag: '🏳️‍🌈', area: null },
] as const;

export const ROASTS = [
  { id: 'light', label: 'ライト', lightness: 62 },
  { id: 'cinnamon', label: 'シナモン', lightness: 56 },
  { id: 'medium', label: 'ミディアム', lightness: 50 },
  { id: 'high', label: 'ハイ', lightness: 44 },
  { id: 'city', label: 'シティ', lightness: 38 },
  { id: 'full_city', label: 'フルシティ', lightness: 32 },
  { id: 'french', label: 'フレンチ', lightness: 26 },
  { id: 'italian', label: 'イタリアン', lightness: 20 },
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
