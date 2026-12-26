import { COUNTRIES, PROCESSES, ROASTS } from '../domain/choices';
import { readLabel, type LabelBean, type LabelLine } from './label';

type Row = [text: string, left: number, top: number, width: number, height: number];

/** 行の並びを、degrees 度（時計回り）傾けて撮った写真から読んだ行にする。長さの単位は写真の幅の 1000 分の 1。 */
function photograph(rows: readonly Row[], degrees = 0): LabelLine[] {
  const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  const at = (x: number, y: number) => [0.5 + (x * cos - y * sin) / 1000, 0.5 + (x * sin + y * cos) / 1000] as const;
  return rows.map(([text, left, top, width, height]) => ({ text, topLeft: at(left, top), topRight: at(left + width, top), bottomLeft: at(left, top + height) }));
}
/** 同じ大きさの行を、上から並べる。 */
const list = (...texts: string[]) => photograph(texts.map((text, index) => [text, 0, 50 * index, 20 * text.length, 30]));

// 架空の袋のラベルを写した写真から、iPhone の文字の読み取りが返した行。読み違えた文字もそのまま含む。
const labels: [title: string, rows: Row[], bean: LabelBean][] = [
  ['縦書き', [
    ['焙萬工房すずめ', 2, 0, 262, 38],
    ['深煎りマンデリン', 3, 70, 647, 88],
    ['スマトラ式', 9, 228, 156, 34],
    ['重厚なコクとハーブの香り', 4, 293, 390, 35],
    ['百グラム', 0, 355, 129, 38],
  ], { name: '深煎りマンデリン', roaster: '焙萬工房すずめ', country: 'indonesia', process: 'wet_hulled', roast: 'french', notes: '重厚なコクとハーブの香り' }],
];

describe('豆の袋の読み取り', () => {
  it.each(labels)('%s', (_, rows, bean) => {
    expect(readLabel(photograph(rows))).toEqual(bean);
  });

  it.each([-20, 14, 90, 180])('%s 度傾いた写真でも同じ欄に入る', (degrees) => {
    for (const [, rows, bean] of labels) expect(readLabel(photograph(rows, degrees))).toEqual(bean);
  });

  it('読めた文字がなければ、何も決めない', () => {
    expect(readLabel([])).toEqual({});
  });
});

/** 初めの行だけを、ほかの行の 2 倍の大きさにして並べる。 */
const headed = (...texts: string[]) => photograph(texts.map((text, index) => [text, 0, index === 0 ? 0 : 40 + 50 * index, (index === 0 ? 40 : 20) * text.length, index === 0 ? 60 : 30]));

describe('コーヒー豆の袋ではない写真では、何も決めない', () => {
  it.each([
    ['お知らせ', ['会議のお知らせ', '日時：1月8日（金） 10:00～11:30', '場所：3階 第2会議室', '持ち物：筆記用具、資料']],
    ['レシート', ['喫茶みなと', 'TEL 03-1111-2222', 'ドリップコーヒー 350円', 'チーズケーキ 480円', '合計 ¥830', 'ありがとうございました']],
    ['メニュー', ['本日のランチ', 'カフェラテ 480円', 'エチオピア 浅煎り 550円', 'ケーキセット 900円']],
    ['紅茶', ['紅茶 アールグレイ', 'ベルガモットの華やかな香り', 'ティーバッグ 20包', '原材料名：紅茶（ケニア、インドネシア）']],
    ['コーヒー牛乳', ['コーヒー牛乳', '乳成分を含む', '製造者：みどり乳業株式会社 大阪市北区1-2-3']],
    ['チョコレート', ['カカオ70%', 'ベトナム産カカオ豆を使用', 'ナッツとキャラメルの風味', '名称：チョコレート']],
    ['ウイスキー', ['Old Harbor', 'Kentucky Straight Bourbon Whiskey', 'Vanilla, caramel, oak']],
    ['本の表紙', ['コーヒーの楽しみ', '世界中のコーヒー文化を徹底解説', '著者：田中一郎', '出版社：コーヒー出版']],
    ['淹れ方の説明', ['おいしい淹れ方', 'お湯を 92℃ に沸かします。', '30 秒蒸らします。', '飲む直前に挽くと香りが立ちます。']],
    ['注意書き', ['ご注意', '開封後は密封して冷蔵庫で保管してください。', '電話 0120-123-456（平日 10:00～17:00）', '4 901234 567894']],
  ])('%s', (_, texts) => {
    expect(readLabel(headed(...texts))).toEqual({});
    expect(readLabel(list(...texts))).toEqual({});
  });
});

describe('名前と店は、手がかりが足りなければ決めない', () => {
  it.each<[string, string[], LabelBean]>([
    ['一括表示からは、生産国と製造者だけを取る', ['名称：レギュラーコーヒー（豆）', '原材料名：コーヒー豆（ケニア）', '内容量：200g', '賞味期限：枠外に記載', '製造者：ABC珈琲焙煎所 東京都渋谷区神宮前1-1-1', 'TEL 03-1234-5678', '4 901234 567894'], { country: 'kenya', roaster: 'ABC珈琲焙煎所' }],
    ['産地の表示は名前にしない', ['ブラジル産', '焙煎日 2026.12.01', '賞味期限 2027.06.01', '03-1234-5678'], { country: 'brazil' }],
    ['バーコードとうたい文句は店にしない', ['ENJOY COFFEE LIFE', '4 901234 567894', 'Product of Brazil', 'Made in Japan', '100% Arabica'], { country: 'brazil' }],
    ['認証の言葉は店にしない', ['ORGANIC', 'Brazil Santos', 'FAIR TRADE', 'Medium Roast', '12 OZ (340g)'], { name: 'Brazil Santos', country: 'brazil', roast: 'medium' }],
    ['注意書きに囲まれた名前を取る', ['コロンビア スプレモ', 'ご使用上の注意', '開封後は密封して冷蔵庫で保管してください', 'お客様相談室 0120-000-000'], { name: 'コロンビア スプレモ', country: 'colombia' }],
    ['店だけの写真では、店だけを取る', ['山田珈琲', 'TEL 03-1234-5678', '〒150-0041 東京都渋谷区神南1-2-3', '賞味期限 2027.01.10'], { roaster: '山田珈琲' }],
    ['ほかに何も分からない大きな文字は、名前にしない', ['山の礼', '日曜の朝に', '架空珈琲'], { roaster: '架空珈琲' }],
  ])('%s', (_, texts, bean) => {
    expect(readLabel(headed(...texts))).toEqual(bean);
    expect(readLabel(list(...texts))).toEqual(bean);
  });
});

describe('欄の名前と値', () => {
  it.each([
    ['【品種】原生種', { variety: '原生種' }], ['●品種 ゲイシャ', { variety: 'ゲイシャ' }], ['品種　ゲイシャ', { variety: 'ゲイシャ' }], ['品種 / Variety: SL28', { variety: 'SL28' }],
    ['農園：架空農園', { farm: '架空農園' }], ['Tasting Notes: Plum, Cola', { notes: 'Plum, Cola' }], ['Notes of Plum & Cola', { notes: 'Plum & Cola' }],
    ['Origin: Buesaco, Colombia', { country: 'colombia', region: 'Buesaco' }], ['産地：ケニア', { country: 'kenya' }],
    ['製造者：架空珈琲 東京都架空区1-2-3', { roaster: '架空珈琲' }],
  ])('%s', (text, bean) => {
    expect(readLabel(list('架空珈琲', text))).toEqual(expect.objectContaining(bean));
  });

  it.each(['カップ オブ エクセレンス 2 位', '標高：1,900m', '内容量：200g', '焙煎日：2026.12.18', '賞味期限 2027.03.20', '200g ¥1,980'])('欄のない「%s」は、どこにも入れない', (text) => {
    expect(Object.values(readLabel(list('架空珈琲', '深煎りブレンド', text)))).toEqual(['深煎りブレンド', '架空珈琲', 'blended', 'french']);
  });
});

describe('選択肢に合わせる', () => {
  it.each([
    ['ライトロースト', 'light'], ['浅煎り', 'light'], ['極浅煎り', 'light'], ['Light', 'light'], ['Light Roast', 'light'],
    ['シナモン', 'cinnamon'], ['Cinnamon Roast', 'cinnamon'],
    ['ミディアム', 'medium'], ['中浅煎り', 'medium'], ['Medium', 'medium'], ['Medium-Light', 'medium'],
    ['ハイロースト', 'high'], ['中煎り', 'high'], ['中煎り（ハイロースト）', 'high'], ['High', 'high'],
    ['シティ', 'city'], ['City+', 'city'], ['シティ+', 'city'],
    ['フルシティ', 'full_city'], ['中深煎り', 'full_city'], ['Full City', 'full_city'], ['Medium-Dark', 'full_city'],
    ['フレンチ', 'french'], ['深煎り', 'french'], ['深炒り', 'french'], ['Dark', 'french'],
    ['イタリアン', 'italian'], ['極深煎り', 'italian'], ['Italian Roast', 'italian'],
    ['エスプレッソ用', undefined], ['Filter', undefined],
  ])('焙煎度「%s」を %s にする', (text, roast) => {
    expect(readLabel(list(`焙煎度：${text}`)).roast).toBe(roast);
  });

  it('焙煎度の目盛りのように、2 つ以上の言葉が並ぶときは決めない', () => {
    expect(readLabel(list('丘の上珈琲', '浅煎り ○ ○ ● ○ ○ 深煎り')).roast).toBeUndefined();
  });

  it.each([
    ['ウォッシュド', 'washed'], ['ウォッシュト（水洗式）', 'washed'], ['Fully Washed', 'washed'],
    ['ナチュラル', 'natural'], ['非水洗式', 'natural'], ['乾燥式', 'natural'], ['Dry Process', 'natural'],
    ['ハニー', 'honey'], ['Red Honey', 'honey'], ['パルプドナチュラル', 'honey'],
    ['アナエロビック ナチュラル', 'anaerobic'], ['嫌気性発酵', 'anaerobic'], ['Anaerobic Washed', 'anaerobic'],
    ['スマトラ式', 'wet_hulled'], ['Wet Hulled', 'wet_hulled'],
    ['セミウォッシュド', undefined], ['Washed / Natural', undefined],
  ])('精製方法「%s」を %s にする', (text, process) => {
    expect(readLabel(list(`精製方法：${text}`)).process).toBe(process);
  });

  it('どの選択肢も、画面に出す名前から決まる', () => {
    for (const { id, label } of COUNTRIES) expect(readLabel(list('架空珈琲', `生産国：${label}`)).country).toBe(id);
    for (const { id, label } of ROASTS) expect(readLabel(list(`焙煎度：${label}`)).roast).toBe(id);
    for (const { id, label } of PROCESSES) expect(readLabel(list(`精製方法：${label}`)).process).toBe(id);
  });

  it.each([
    ['生産国：フィリピン', undefined], ['Origin: Colombia & Brazil', 'blended'], ['産地：パナマ ボケテ地区', 'panama'], ['モカ イルガチェフェ', 'ethiopia'], ['スマトラ マンデリン', 'indonesia'],
    ['Origin: Uganda', 'uganda'], ['Product of D.R. Congo', 'dr_congo'], ['ZAMBIA', 'zambia'], ['Malawi Mzuzu', 'malawi'],
    ['Ecuador', 'ecuador'], ['Cuba Crystal Mountain', 'cuba'], ['ドミニカ バラオナ', 'dominican_republic'], ['Dominican Republic', 'dominican_republic'],
    ['ペルー カハマルカ', 'peru'], ['Peruvian Cusco', 'peru'], ['Bolivia Caranavi', 'bolivia'], ['México Chiapas', 'mexico'], ['オアハカ', 'mexico'],
    ['インド モンスーンマラバール', 'india'], ['Indian Mysore', 'india'], ['Thailand', 'thailand'], ['ドイチャン', 'thailand'], ['中国 雲南省', 'china'], ['Yunnan China', 'china'],
    ['ハワイコナ', 'hawaii'], ["Hawai'i", 'hawaii'], ['100% Kona Coffee', 'hawaii'], ['コナコーヒー', 'hawaii'],
    ['ティモール', 'east_timor'], ['Timor-Leste Ermera', 'east_timor'], ['Myanmar', 'myanmar'], ['Laos Bolaven', 'laos'],
  ])('生産国「%s」を %s にする', (text, country) => {
    expect(readLabel(list(text, '架空珈琲店')).country).toBe(country);
  });

  it.each([
    ['生産国：インドネシア', 'indonesia'], ['生産国：インド', 'india'], ['Indonesia', 'indonesia'], ['India', 'india'], ['生産国：タイ', 'thailand'], ['タイ・チェンライ', 'thailand'],
    ['新しいスタイル', undefined], ['タイプ', undefined], ['ブラインドテイスティング', undefined], ['ココナッツ', undefined], ['ミックスコーヒー', undefined], ['ロハスな豆', undefined],
    ['モザンビーク', undefined], ['ハイブリッド・デ・ティモール', undefined], ['ティモール・ハイブリッド', undefined], ['Timor Hybrid', undefined],
    ['中国製', undefined], ['Made in China', undefined], ['岡山県 中国地方', undefined],
  ])('似た言葉と取り違えずに、「%s」を %s にする', (text, country) => {
    expect(readLabel(list(text, '架空珈琲店')).country).toBe(country);
    // 袋の材料や品種の言葉が、国の名前と並んでいても、国を決められる
    if (country === undefined) expect(readLabel(list('エチオピア', text, '架空珈琲店')).country).toBe('ethiopia');
  });

  it('加えた国でも、地域の欄が埋まる', () => {
    for (const [text, region] of [['ペルー クスコ', 'クスコ'], ['ハワイ コナ', 'コナ'], ['エクアドル ロハ', 'ロハ'], ['Uganda Bugisu', 'Bugisu']]) expect(readLabel(list(text, '架空珈琲店')).region).toBe(region);
  });
});
