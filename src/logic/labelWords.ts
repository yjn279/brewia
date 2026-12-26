import type { CountryId, ProcessId, RoastId } from '../domain/choices';

// 豆の袋に書かれる、日本語と英語の言葉。英語は大文字と小文字を区別しない。

/**
 * 生産国の書き方。国の名前のほか、その国だけを指す産地と銘柄の名前（regions）からも国を決める。regions は、書かれていれば地域の欄に入れる。
 * 短い名前は、ほかの語の一部（「スタイル」のタイ、「ブラインド」のインド、「ココナッツ」のコナ、「ミックスコーヒー」のクスコ、「ロハス」のロハ）からは取らない。
 */
export const COUNTRY_WORDS: Record<Exclude<CountryId, 'blended'>, { country: RegExp; regions?: RegExp }> = {
  bolivia: { country: /ボリビア|\bbolivian?\b/i, regions: /カラナビ|ユンガス|\bcaranavi\b|\byungas\b/i },
  brazil: { country: /ブラジル|\bbra[sz]il(?:ian)?\b/i, regions: /ミナス ?ジェライス|セラード|モジアナ|スル・?デ・?ミナス|バイーア|マンチケイラ|\bminas gerais\b|\bcerrado\b|\bmogiana\b|\bsul de minas\b|\bbahia\b|\bmantiqueira\b/i },
  burundi: { country: /ブルンジ|\bburundian?\b/i, regions: /カヤンザ|ンゴジ|ムインガ|\bkayanza\b|\bngozi\b|\bmuyinga\b/i },
  china: { country: /中国(?!製|地方)|(?<!made in )\bchina\b|\bchinese\b/i, regions: /雲南|ユンナン|\byunnan\b|\bpu'?er\b/i },
  colombia: { country: /コロンビア|\bcolombian?\b/i, regions: /ウ[ィイ]ラ|ナリーニョ|カウカ|トリマ|アンティオキア|キンディオ|サンタンデール|\bhuila\b|\bnari[nñ]o\b|\bcauca\b|\btolima\b|\bantioquia\b|\bquind[ií]o\b|\bsantander\b/i },
  costa_rica: { country: /コスタ ?リカ|\bcosta rican?\b/i, regions: /タラス|ウ[エェ]スト・?バレー|セントラル・?バレー|トレス・?リオス|\btarraz[uú]\b|\bwest valley\b|\bcentral valley\b|\btres r[ií]os\b/i },
  cuba: { country: /キューバ|\bcuban?\b/i, regions: /クリスタル・?マウンテン|\bcrystal mountain\b/i },
  dominican_republic: { country: /ドミニカ|\bdominican\b/i, regions: /バラオナ|ハラバコア|シバオ|\bbarahona\b|\bjarabacoa\b|\bcibao\b/i },
  dr_congo: { country: /コンゴ|\bcongo(?:lese)?\b/i, regions: /[南北]キ[ブヴ]|イトゥリ|\b(?:south|north) kivu\b|\bituri\b/i },
  east_timor: { country: /(?<!デ[・ ]?)ティモール(?![・ ]?ハイブリッド)|\beast timor\b|\btimor[- ]leste\b/i, regions: /エルメラ|レテフォホ|マウベシ|\bermera\b|\bletefoho\b|\bmaubess?e\b/i },
  ecuador: { country: /エクアドル|\becuador(?:[ei]an)?\b/i, regions: /ピチンチャ|(?<![ァ-ヶー])ロハ(?![ァ-ヶー])|\bpichincha\b|\bloja\b/i },
  el_salvador: { country: /エル・? ?サルバドル|\bel salvador\b|\bsalvadoran\b/i, regions: /サンタ・? ?アナ|アパネカ|チャラテナンゴ|\bsanta ana\b|\bapaneca\b|\bchalatenango\b/i },
  ethiopia: { country: /エチオピア|\bethiopian?\b/i, regions: /[イェ]+ルガチ[ェエ]フ?[ェエ]?|シダ[モマ]|グジ|ハラール?|ジンマ|ゲデブ|\byirgach?eff?e\b|\bsidam[ao]\b|\bguji\b|\bharr?ar\b|\blimu\b|\bjimma\b|\bgedeb\b/i },
  guatemala: { country: /グ[アァ]テマラ|\bguatemalan?\b/i, regions: /アンティグア|ウ[エェ]ウ[エェ]テナンゴ|アティトラン|コバン|アカテナンゴ|\bantigua\b|\bhuehuetenango\b|\batitl[aá]n\b|\bcob[aá]n\b|\bacatenango\b/i },
  hawaii: { country: /ハワイ|\bhawai['’]?i(?:an)?\b/i, regions: /(?<=ハワイ[・ ]?)コナ|(?<![ァ-ヶー])コナ(?=[・ ]?コーヒー)|\bkona\b|\bka['’]u\b/i },
  honduras: { country: /ホンジュラス|ホンデュラス|\bhonduras\b|\bhonduran\b/i, regions: /コパン|コマヤグア|マルカラ|サンタ・?バルバラ|\bcop[aá]n\b|\bcomayagua\b|\bmarcala\b|\bsanta b[aá]rbara\b/i },
  india: { country: /(?<![ァ-ヶー])インド(?!ネシア)|\bindian?\b/i, regions: /マラバール|マイソール|\bmalabar\b|\bmysore\b/i },
  indonesia: { country: /インドネシア|マンデリン|\bindonesian?\b|\bmandh?eling\b/i, regions: /スマトラ(?!式)|リントン|アチェ|ガヨ|トラジャ|スラウェシ|キンタマーニ|\bsumatra\b|\blintong\b|\baceh\b|\bgayo\b|\btoraja\b|\bsulawesi\b|\bkintamani\b/i },
  jamaica: { country: /ジャマイカ|\bjamaican?\b/i, regions: /ブルー・?マウンテン|\bblue mountain\b/i },
  kenya: { country: /ケニア|ケニヤ|\bkenyan?\b/i, regions: /ニ[エイ]リ|キリニャガ|キアンブ|エンブ|ムランガ|\bnyeri\b|\bkirinyaga\b|\bkiambu\b|\bembu\b|\bmurang'?a\b/i },
  laos: { country: /ラオス|\blaos\b|\blaotian\b/i, regions: /ボラベン|ボーラウ?ェン|\bbolaven\b/i },
  malawi: { country: /マラウ[イィ]|\bmalawi(?:an)?\b/i, regions: /ムズズ|ミスク|\bmzuzu\b|\bmisuku\b/i },
  mexico: { country: /メキシコ|\bm[eé]xic(?:o|an)\b/i, regions: /チアパス|オアハカ|ベラクルス|\bchiapas\b|\boaxaca\b|\bveracruz\b/i },
  myanmar: { country: /ミャンマー|\bmyanmar\b/i, regions: /ユアンガン|シャン州|\by[wu]angan\b|\bshan state\b/i },
  nicaragua: { country: /ニカラグア|\bnicaraguan?\b/i, regions: /ヒノテガ|マタガルパ|ヌエバ・?セゴビア|\bjinotega\b|\bmatagalpa\b|\bnueva segovia\b/i },
  panama: { country: /パナマ|\bpanama(?:nian)?\b/i, regions: /ボケテ|\bboquete\b/i },
  papua_new_guinea: { country: /パプア|\bpapua\b|\bPNG\b/i, regions: /ゴロカ|ハーゲン|\bgoroka\b|\b(?:mt\.?|mount) hagen\b/i },
  peru: { country: /ペルー|\bperu(?:vian)?\b/i, regions: /カハマルカ|チャンチャマイヨ|(?<![ァ-ヶー])クスコ(?![ァ-ヶー])|\bcajamarca\b|\bchanchamayo\b|\bcu[sz]co\b/i },
  rwanda: { country: /ルワンダ|\brwandan?\b/i, regions: /ニャマガベ|ニャマシェケ|フイエ|ルチロ|ガケンケ|\bnyamagabe\b|\bnyamasheke\b|\bhuye\b|\brutsiro\b|\bgakenke\b/i },
  tanzania: { country: /タンザニア|\btanzanian?\b/i, regions: /キリマンジャロ|ムベヤ|アルーシャ|ンゴロンゴロ|\bkilimanjaro\b|\bmbeya\b|\barusha\b|\bngorongoro\b/i },
  thailand: { country: /(?<![ァ-ヶー])タイ(?![ァ-ヶー])|\bthai(?:land)?\b/i, regions: /チェンライ|チェンマイ|ドイ・?(?:チャン|トゥン)|\bchiang (?:rai|mai)\b|\bdoi (?:chaang|tung)\b/i },
  uganda: { country: /ウガンダ|\bugandan?\b/i, regions: /ブギス|ルウェンゾリ|\bbugisu\b|\brwenzori\b/i },
  vietnam: { country: /ベトナム|ヴェトナム|\bviet ?nam(?:ese)?\b/i, regions: /ダラット|ラムドン|\bda ?lat\b|\blam dong\b/i },
  yemen: { country: /イエメン|\byemeni?\b/i, regions: /バニー?・?マタル|ハラズ|\bbani matari?\b|\bharaaz\b/i },
  zambia: { country: /ザンビア|\bzambian?\b/i, regions: /カサマ|\bkasama\b/i },
};

export const BLEND = /ブレンド|\bblend(?:ed)?\b/i;

/** 精製方法の書き方。アナエロビックは、ほかの精製方法と並べて書かれることがある（「アナエロビック ナチュラル」）。 */
export const PROCESS_WORDS: Record<ProcessId, RegExp> = {
  washed: /(?<!セミ[・ ]?)[ウヴ][ォオ]ッシュ|(?<!半|非)水洗(?!所|場)|(?<!semi[- ]|un)\bwashed\b|\bwet[- ]process/i,
  natural: /(?<!パルプド[・ ]?)ナチュラル|乾燥式|非水洗|(?<!pulped )\bnatural\b|\b(?:dry|unwashed)[- ]process/i,
  honey: /ハニー|パルプド[・ ]?ナチュラル|\bhoney\b|\bmiel\b|\bpulped natural\b/i,
  anaerobic: /アナ[エェ]ロ|嫌気性|\banaerobic\b/i,
  wet_hulled: /スマトラ式|ウ[エェ]ット[・ ]?ハル|\bwet[- ]?hull|\bgiling basah\b/i,
};

/** 焙煎度の名前。1 つだけ書かれていれば、それに決める。 */
export const ROAST_NAMES: Record<RoastId, RegExp> = {
  light: /(?<!ミディアム)ライト ?ロースト|(?<!medium[- ])\blight[- ]roast/i,
  cinnamon: /シナモン ?ロースト|\bcinnamon[- ]roast/i,
  medium: /(?<!ライト)ミディアム ?ロースト|(?<!light[- ])\bmedium[- ]roast/i,
  high: /ハイ ?ロースト|\bhigh[- ]roast/i,
  city: /(?<!フル ?)シティ ?\+? ?ロースト|(?<!full[- ]?)\bcity ?\+?[- ]?roast/i,
  full_city: /フル ?シティ|\bfull[- ]?city\b/i,
  french: /フレンチ ?ロースト|\bfrench[- ]roast/i,
  italian: /イタリアン ?ロースト|\bitalian[- ]roast/i,
};

/** 煎りの深さの言い方と、それに当たる焙煎度。名前が書かれていないときだけ使う。 */
export const ROAST_DEPTHS: Partial<Record<RoastId, RegExp>> = {
  light: /極浅(?:[煎炒]|焙煎)|(?<![極中])浅(?:[煎炒]|焙煎)/,
  medium: /中浅(?:[煎炒]|焙煎)|ミディアムライト|\blight[- ]medium\b|\bmedium[- ]light\b/i,
  high: /中(?:[煎炒]|焙煎)/,
  full_city: /中深(?:[煎炒]|焙煎)|ミディアムダーク|\bmedium[- ]dark\b/i,
  french: /(?<![極中])深(?:[煎炒]|焙煎)|(?<!ミディアム)ダーク ?ロースト|(?<!medium[- ])\bdark[- ]roast/i,
  italian: /極深(?:[煎炒]|焙煎)/,
};

/** 品種の名前 1 つ。 */
const VARIETY = String.raw`(?:(?:レッド|イエロー|ピンク|オレンジ|red|yellow|pink|orange)[・ ]?)?(?:ブルボン|カトゥ?[ーウゥ]?アイ|bourbon|catua[iíl])|ゲイ?シャ|ティピカ|カ(?:トゥ|ツ)ーラ|カティモール|カスティージョ|パカマラ|パカス|マラゴジ[ッー]?[ペプ]|ルイル ?11|バティアン|在来種?|原生種|エアルーム|ムンド・?ノー?ボ|シドラ|ウシュ・?ウシュ|ビジャ・?サルチ|SL[-. ]?(?:28|34)|\bK7\b|\b74(?:110|112|158)\b|\b(?:g[ue]{1,2}i?sha|typica|caturra|catimor|castillo|pacamara|pacas|maragog[yi]pe|ruiru ?11|batian|heirloom|landraces?|mundo novo|sidra|wush wush|villa sarchi|parainema)\b`;
/** 続けて書かれた品種の並び（「SL28, SL34」）。 */
export const VARIETIES = new RegExp(`(?:${VARIETY})(?:(?: ?[,、/・&+] ?| )(?:${VARIETY}))*`, 'i');

/** 農園・農協・水洗所の名前。 */
export const FARM = new RegExp([
  '[ァ-ヶー・A-Za-z]+ ?(?:農園|農場|農協|水洗所|精製所|ファクトリー|ウォッシング・?ステーション)',
  String.raw`\b(?:Finca|Fazenda|Hacienda|FINCA|FAZENDA|HACIENDA)(?: [A-Z][\w'’]*)+`,
  String.raw`\b(?:[A-Z][\w'’]* )+(?:Estate|Farm|Washing Station|Factory|Cooperative|ESTATE|FARM|WASHING STATION|FACTORY|COOPERATIVE)\b`,
].join('|'));

/** 風味の言葉。2 つ以上あれば、味わいの説明とみなす。 */
export const FLAVORS = new RegExp([
  '風味|香り|余韻|後味|口当たり|酸味|苦味|苦さ|苦み|甘[みさい]|コク|すっきり|まろやか|なめらか|華やか|芳醇|フルーティ|フローラル|スパイス|ハーブ|ワイン|紅茶|緑茶|茶',
  'ジャスミン|ローズ|ラベンダー|花|柑橘|シトラス|レモン|ライム|オレンジ|グレープフルーツ|ベルガモット|マンダリン|みかん|ゆず',
  'ベリー|カシス|チェリー|ぶどう|グレープ|りんご|アップル|桃|ピーチ|プラム|アプリコット|マンゴー|パイナップル|ライチ|メロン|トロピカル|レーズン|洋梨',
  'チョコ|カカオ|ココア|ナッツ|アーモンド|くるみ|キャラメル|カラメル|黒糖|糖|シュガー|はちみつ|ハチミツ|蜂蜜|ハニー|バニラ|メープル|トフィー|シナモン|キャンディ',
  String.raw`\b(?:sweet|bright|juicy|rich|smooth|crisp|earthy|smok[ey]y?|finish|undertones|floral|fruity|spic[ey]s?|cedar|herbal|wine|tea|cola|jasmine|rose|lavender|hibiscus|bergamot|citrus|lemon|lime|orange|mandarin|tangerine|grapefruit|zest|\w*berry|\w*berries|\w*currant|cherry|grape|apple|peach|nectarine|plum|apricot|mango|pineapple|lychee|melon|tropical|raisin|pear|rhubarb|fig|chocolate|cacao|cocoa|nibs|nut|nuts|nutty|hazelnut|almond|pecan|walnut|caramel|toffee|molasses|sugar|honey|vanilla|maple|cinnamon|butter|cream)\b`,
].join('|'), 'gi');

/** 英語で風味を並べる前置き（「Notes of plum and chocolate」）。 */
export const FLAVORS_OF = /\b(?:notes|hints|flavou?rs|aromas) of (.+?)\.?$/i;

/** コーヒー豆の袋だと分かる言葉。 */
export const COFFEE = /コーヒー|珈琲|焙煎|精製|生豆|[煎炒]り|ロースト|エスプレッソ|スプレモ|ピーベリー|\bcoffee\b|\broast|\bespresso\b|\bsupremo\b|\bpeaberry\b|\bSHB\b/i;

/** コーヒー豆ではない品物の言葉。 */
export const OTHER_GOODS = /ティー ?バッグ|\btea ?bags?\b|インスタント|牛乳|飲料|出版|\bISBN\b|\binstant\b|\bwhisk(?:e?y|ies)\b/i;

/** 店と銘柄の名前に入る言葉。 */
export const ROASTER = /珈琲|コーヒー|焙煎(?!度|日|し|所の|後)|喫茶|(?<!デ)カフェ(?!イン|ラテ|オレ)|ロースター|\bcoffee\b|\bcaf[eé]\b|\broast(?!s?\b|ed\b)\w+|\bbeans\b|\bespresso\b/i;
/** ROASTER の言葉だけでできた行（ロゴの 2 行目の「COFFEE ROASTERS」）。 */
export const ROASTER_ONLY = /^(?:(?:coffee|roasters?|roastery|roasting|company|co\.?|beans|specialty|&|珈琲店?|コーヒー|焙煎所|ロースターズ?) ?)+$/i;

/** 名前にも店にも味わいにもしない言葉。 */
export const NOISE = new RegExp([
  // 量、日付、値段。
  '\\d ?(?:g|kg|oz|ml|lbs?|m|masl)\\b|\\d ?(?:グラム|円|℃|%|°C)|[〇一二三四五六七八九十百]+グラム|[¥★☆○●◯]|\\d{1,4}[./-]\\d{1,2}(?:[./-]\\d|\\b)|\\d{4}年',
  // 住所と連絡先。
  '〒|☎|電話|\\b(?:tel|fax|phone)\\b|\\d{2,4}-\\d{2,4}-\\d{3,4}|https?:|www\\.|\\.(?:com|jp|net)\\b|@|[都道府県].{1,6}[市区町村郡]|[市区町村].*\\d-\\d|^\\d+ .*\\b(?:st|street|ave|avenue|rd|road|blvd)\\b',
  // 品物の種類、豆の状態、産地の表示。
  'レギュラーコーヒー|カフェインレス|コーヒー[豆粉]|珈琲豆|(?:ドリップ|アイス|ホット)コーヒー|\\bcoffee beans?\\b|\\bwhole beans?\\b|\\bground\\b|豆のまま|粉$|産$|^(?:product|made|grown|roasted|packed|produced) (?:of|in|by)\\b|\\b(?:filter|espresso|omni) roast\\b',
  // 期限、保存、注意、問い合わせ、栄養、会計。
  '賞味|消費期限|焙煎日|焙煎後|製造|販売|保存|保管|開封|注意|アレル|お客様|相談|問い?合わ?せ|原材料|成分|栄養|エネルギー|脱酸素|リサイクル|外袋|袋の|合計|小計|税込|レジ|注文|メニュー|ランチ|セット$|淹れ方|カップ ?オブ',
  '\\b(?:best (?:before|by|within|enjoyed)|net|roasted|storage|store in|allerg\\w*|ingredients|nutrition\\w*|recycl\\w*|customer|serving|brew(?:ing)? guide|cup of excellence)\\b',
  // 宣伝と認証だけの行。
  '^(?:(?:organic|fair ?trade|single[- ]origin|specialty|premium|limited|certified|new|direct trade|rain ?forest alliance|coffee|オーガニック|有機(?:JAS)?|フェアトレード|シングルオリジン|スペシャルティ|コーヒー|限定|数量限定|期間限定|新発売|新商品|人気|おすすめ|自家焙煎|No\\.? ?1|1位|[・!&/-]) ?)+$',
].join('|'), 'i');

/** 店や豆の名前ではない、文とうたい文句に入る言葉。 */
export const SENTENCE = /[。を]|[a-z]{3}\.$|(?:です|ます|ました|ません|ください|下さい|ましょう)!?$|\b(?:please|enjoy|you|your|we|our|is|are|lovers?|crafted|perfect|great)\b|(?:コーヒー|珈琲)の(?!店)|こだわり|暮らし|毎日|一杯|美味し|おいし|香り|味わ|ひととき|あなた|ための|お届け|新鮮|自慢|厳選|感謝|ありがとう/i;

/** 欄の名前。袋では、値の左か上に書かれる。other は、アプリに欄のないもの。 */
export const KEYS = {
  name: '商品名|銘柄|豆の名前|product(?: name)?|coffee name',
  roaster: '焙煎者|製造者|製造元|製造所|販売者|販売元|加工者|加工所|ロースター|roaster|roasted by',
  origin: '生?豆?(?:生産|原産)国名?|国名?|country(?: of origin)?|origin',
  place: '原?産地|from|sourced from',
  materials: '原材料名?',
  region: '(?:生産|栽培)?(?:地域|地区|地方|エリア)|生産地|region|area|district',
  farm: '農園名?|農場|生産者名?|生産処理場|精製所|ステーション|ファクトリー|farm|estate|producers?|growers?|(?:washing )?station',
  variety: '(?:栽培)?品種|variet(?:y|ies|als?)|cultivars?',
  process: '精製(?:方法|処理)?|(?:生産)?処理(?:方法)?|プロセス|process(?:ing)?(?: method)?',
  roast: '焙煎(?:度(?:合い?)?)?|煎り具合|ロースト|roast(?: level| degree| profile)?',
  notes: '風味|香味|味わい|味|特徴|フレーバー(?:ノート)?|テイスト|テイスティング(?:ノート|コメント)?|カップ(?! ?オブ)(?:ノート|コメント|プロファイル)?|(?:(?:tasting|cupping|flavou?r|cup) )?(?:notes?|profile)|flavou?rs?|cup|(?:we )?taste|tastes like',
  kind: '名称',
  other: '住所|連絡先|注意事項|お?問い?合わ?せ(?:先)?|バーコード|barcode|標高|高度|altitude|elevation|内容量|賞味期限|保存方法|挽き[目方]|焙煎日|roast(?:ed)? (?:date|on)|net(?: wt\\.?| weight)?|weight|収穫[年期]?|harvest|crop(?: year)?|規格|等級|グレード|grade|スクリーン|価格|price',
} as const;
