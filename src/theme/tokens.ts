import type { TextStyle } from 'react-native';
import type { RoastId } from '../domain/choices';

// 明るい表示はミルク色の地に焦げ茶の文字、暗い表示は黒に近い茶の地に生成りの文字。面は、地より少し明るい 1 種類。
// 濃い茶（primary）は主ボタンと選択とタイマーの注ぐ間の線、accent は淹れたコーヒーが示すこと（飲んだ味わい、そこから出る提案）で、明るい表示では同じ色。
// 蛍光ペンの黄（tip）は、初めての操作を教える吹き出しだけに使い、ほかのどの色とも紛れないようにする。
const lightColors = {
  background: '#F8F4EF',
  // surfacePressed は押しているあいだの面と、投数の足し引きの面と、味わいの小さな印の地。
  surface: '#FCFAF7',
  surfacePressed: '#F0E9E1',
  // glass は、面の色のボタン（上端の行、「落ち切り」、絞り込み）をガラスで描くときに付ける色。
  glass: '#FFFFFF80',
  text: '#22150D',
  // textMuted は名前と単位。
  textMuted: '#716156',
  primary: '#5A341D',
  onPrimary: '#FFFFFF',
  // selectedMuted は、濃い茶の面（primary）の上の名前・単位・取り消しの印。
  selectedMuted: '#DCC9BB',
  accent: '#5A341D',
  onAccent: '#FFFFFF',
  // accentSurface は提案を反映するボタンの面。accentFaint は、味わいの図のほかの人の丸と、味わいの傾向の、いちばんうすい丸。
  accentSurface: '#F2E6DA',
  accentFaint: '#D3B9A4',
  disabledSurface: '#EEE7DF',
  disabledText: '#716156',
  // tick はダイヤルの目盛りと、未記録の味わいの印の線と、味わいの傾向の、選んだことのない所の点、tickMajor は数字を添える太い目盛り、味わいの図と印の線。
  tick: '#D5C8BC',
  tickMajor: '#8D7B6D',
  // faint は、味わいの図の未記録の丸。
  faint: '#E2D8CE',
  // ringTrack はタイマーの輪の空き、ringWait は待つ間の輪の線。
  ringTrack: '#EDE1D7',
  ringWait: '#C9AE98',
  // shade は、引き出しの後ろに残る画面を暗くする色。
  shade: 'rgba(34,21,13,0.32)',
  danger: '#A3352B',
  // onDanger は危険色の面の上の文字と印。
  onDanger: '#FFFFFF',
  // onTip は吹き出しの文と閉じる印。
  tip: '#F8D775',
  onTip: '#22150D',
  // google は Google でログインするボタンの面と文字。Google の決まりにある、明暗のどちらでも使える配色。
  google: '#F2F2F2',
  onGoogle: '#1F1F1F',
} as const;

type ThemeColors = { [Key in keyof typeof lightColors]: string };

const darkColors: ThemeColors = {
  background: '#15100D',
  surface: '#241B16',
  surfacePressed: '#33271F',
  glass: '#FFDEC410',
  text: '#F5EDE6',
  textMuted: '#B5A498',
  primary: '#98603D',
  onPrimary: '#FFFFFF',
  selectedMuted: '#FBF0E7',
  accent: '#DDAA80',
  onAccent: '#24130A',
  accentSurface: '#3B2A1E',
  accentFaint: '#654632',
  disabledSurface: '#261D17',
  disabledText: '#A8978A',
  tick: '#55463B',
  tickMajor: '#9A897B',
  faint: '#453830',
  ringTrack: '#2D211A',
  ringWait: '#685041',
  shade: 'rgba(0,0,0,0.5)',
  danger: '#F0A08F',
  onDanger: '#24130A',
  tip: '#EFC964',
  onTip: '#22150D',
  google: '#F2F2F2',
  onGoogle: '#1F1F1F',
};

// 面と主ボタンのふちと影（boxShadow）。左上と右下の内側の 1px はふちの光。明るい表示の面は、内側のにじみと外側の 1px の線と淡い影を持つ。暗い表示の面とボタンには影がなく、ふちの光で面を見分ける。
// float は主ボタンの下に落ちる影で、ふちをシステムが描くガラスでは、これだけを足す。drawer は引き出しの右に落ちる影で、明暗の両方にある。
const rim = (color: string, end = color) => `inset 1px 1px 0 0 ${color}, inset -1px -1px 0 0 ${end}`;
const float = '0 6px 16px rgba(90,52,29,0.2)';
const lightShadows = {
  surface: `inset 0 0 8px 1px rgba(255,255,255,0.95), ${rim('#FFFFFF')}, 0 0 0 1px rgba(80,45,20,0.07), 0 10px 28px rgba(90,55,25,0.05)`,
  primary: `${rim('rgba(255,226,198,0.5)')}, ${float}`,
  float,
  drawer: '4px 0 24px rgba(34,21,13,0.16)',
};
const darkShadows: typeof lightShadows = {
  surface: rim('rgba(255,232,212,0.22)', 'rgba(255,232,212,0.14)'),
  primary: rim('rgba(255,232,212,0.4)', 'rgba(255,232,212,0.25)'),
  float: '',
  drawer: '4px 0 24px rgba(0,0,0,0.5)',
};

// 焙煎度の色の見本。CIELAB の L* をライト 62 からイタリアン 20 まで 6 ずつ等間隔に下げ、浅いほど黄みの強い茶、深いほど黒に近い（docs/app.md の「焙煎度の色」）。
// 明暗の表示で同じ色を使う。
const roastColors = {
  light: '#BA8D5D',
  cinnamon: '#AD7C4E',
  medium: '#9E6C41',
  high: '#8D5D37',
  city: '#7B4F2F',
  full_city: '#68432B',
  french: '#533728',
  italian: '#3D2D27',
} as const satisfies Record<RoastId, string>;

// headerTop は、上の安全な範囲と、上端の行の間。sm は見出し語と中身の間、gap は面どうしとボタンどうし、face は面の内側の左右、edge は画面の左右、xl は話が変わる所。inset は、まとまりの面の中で、選択と押下の塗りが内側に空ける幅。
const space = { none: 0, hair: 2, xs: 4, inset: 6, headerTop: 6, sm: 8, md: 12, gap: 14, lg: 16, face: 20, edge: 20, xl: 24 } as const;
// surface は面、fill は面の中の塗り、full はボタンと印、drawer は引き出しの右の角。
const radius = { fill: 14, surface: 20, drawer: 28, full: 999 } as const;

// iOS の標準書体を使う。大きさは 96・80・44・28・17・13 の 6 段階、太さは 400・500・600 の 3 段階。
// clock はタイマーの円の中の時刻で、円の直径に比例して縮める。amount は総抽出時間の数字、readout は計測中の下の面の累計湯量と残り時間。
// clock と amount と readout の行の高さは、書体の標準の行の高さ（大きさの約 1.2 倍）より低くしない。低いと、iOS は数字を行の上へ寄せて描き、面や円の中心からずれる。
// 数字は等幅にする。figure は条件の数字、field は値の上の名前と、列の名前と、単位。
// google は「Google で続ける」の文字で、上に並ぶ標準の Apple のボタンの文字と、大きさと太さをそろえる。
// flag は一覧の行と使う豆の行の左に置く国旗の絵文字で、幅が size.flag になる大きさ。文字ではなく印なので、6 段階に含めず、文字が大きくても大きさを変えない。
const typography = {
  clock: { fontSize: 96, lineHeight: 116, fontWeight: '500', fontVariant: ['tabular-nums'], letterSpacing: -2.4 },
  amount: { fontSize: 80, lineHeight: 96, fontWeight: '500', fontVariant: ['tabular-nums'], letterSpacing: -2 },
  readout: { fontSize: 44, lineHeight: 54, fontWeight: '500', fontVariant: ['tabular-nums'], letterSpacing: -1 },
  figure: { fontSize: 28, lineHeight: 34, fontWeight: '600', fontVariant: ['tabular-nums'] },
  body: { fontSize: 17, lineHeight: 24, fontWeight: '400' },
  label: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
  button: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
  google: { fontSize: 23, lineHeight: 30, fontWeight: '500' },
  number: { fontSize: 17, lineHeight: 24, fontWeight: '400', fontVariant: ['tabular-nums'] },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400', fontVariant: ['tabular-nums'] },
  field: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  overline: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  flag: { fontSize: 22, lineHeight: 36 },
} satisfies Record<string, TextStyle>;

export type TypographyName = keyof typeof typography;

// 文字の拡大の上限（端末の設定に対する倍率）。0 は上限なし。
// 本文は端末の設定に従い、時計・数字・名前は面に収まる範囲で止める。ボタンと上端の見出し（button）は、高さを変えずに 1 行で収まるところで止める。
// ログインのボタン（google）は、高さも同じ倍率で変え、幅 375 の画面の引き出しに 1 行で収まるところで止める。
const maxFontScale: Record<TypographyName, number> = {
  clock: 1,
  amount: 1,
  readout: 1,
  figure: 1.4,
  body: 0,
  label: 0,
  button: 2,
  google: 1.2,
  number: 2,
  caption: 2,
  field: 2,
  overline: 2,
  flag: 1,
};

// 意味とアイコンの対応。1 つの意味には全画面で同じ 1 つを使う。値は SF Symbols の名前で、coffeeBean だけは SF Symbols にないため Icon が描くコーヒー豆。
const icons = {
  records: 'cup.and.saucer',
  beans: 'coffeeBean',
  pourStart: 'play.fill',
  pourEnd: 'pause.fill',
  addPerson: 'person.badge.plus',
  share: 'square.and.arrow.up',
  delete: 'trash',
  selected: 'checkmark',
  close: 'xmark',
  clear: 'xmark.circle.fill',
  decrease: 'minus',
  increase: 'plus',
  back: 'chevron.left',
  choose: 'chevron.up.chevron.down',
  next: 'chevron.right',
  outside: 'arrow.up.right',
  filter: 'line.3.horizontal.decrease',
  preset: 'bookmark',
  edit: 'pencil',
  myPage: 'person',
  photo: 'camera',
  apple: 'apple.logo',
} as const;

export type IconName = keyof typeof icons;

const shared = {
  space,
  icons,
  // 使う豆の行とプリセットの行の大きさ（pt）。height は行の高さ。
  // inset は上下の余白で、名前の 2 行が height に収まる幅。edge は面の端、name は国旗（かしおり）と名前の間、mark は名前と前回の味わいの印の間。
  // 左右の余白は、標準の文字で、幅 375 の画面でもよくある長さの豆の名前（「イルガチェフェ G1」）が 1 行に収まる大きさ。
  chooserRow: { height: 56, inset: 4, edge: 16, name: 8, mark: 8 },
  // タイマーの円の大きさ（pt）。diameter は円のいちばん大きい直径、width は輪の線の太さ、inset は円のふちから線の外側まで。小さい円では、同じ比で縮める。
  // least は円のいちばん小さい直径。clearance は、上端の行から使う豆の行までの高さのうち、円の上下に残す分で、below は、残りのうち円の下に置く割合。
  // phase は、円の中心から、上の「注ぐ」「待つ」と下の「経過」の行の中心までの長さ。
  ring: { diameter: 330, least: 93, width: 12, inset: 9.5, clearance: 24, below: 0.28, phase: 62 },
  // コーヒー豆のアイコンの形。値はアイコンの一辺に対する比で、tilt だけは傾き（度、負は左回り）。
  // 傾けた楕円の輪郭（width・height）と、中央の S 字の溝（長さ crease、片側のふくらみ bulge）を、線の太さ stroke で描く。stroke は SF Symbols の medium にそろえる。
  // beads は溝を形づくる丸の間の数（丸は 1 つ多い）で、比ではない。
  coffeeBean: { stroke: 0.075, width: 0.6, height: 0.9, tilt: -35, crease: 0.56, bulge: 0.07, beads: 48 },
  // 目盛りのダイヤルの大きさ（pt）。gap は 1 目盛りの間隔、side は左右の「−」「＋」の幅、axis は目盛りと中央の印の真ん中の高さ、label は太い目盛りの数字の上端（どちらも面の上端から）。
  // minor・half・major は目盛りの長さで、太さは line。mark は中央の印。labelScale は、数字が面と隣の数字に収まる拡大の上限。
  // hold は、目盛りを送るスクロールの上下の遊び。ダイヤルに触れた指がこのスクロールに取られ、本文の縦のスクロールが始まらない。左右の遊びは gap。
  // spare は、速く払って描き直しが遅れても目盛りが途切れないように、画面の左右に余らせて描く長さ。
  dial: { height: 76, gap: 10, side: 52, axis: 28, label: 46, labelScale: 1.4, minor: 11, half: 17, major: 24, line: 1.5, mark: { width: 3.5, height: 36 }, hold: 1, spare: 400 },
  // 味わいの図の大きさ（pt）。寸法の決め方は src/components/taste.ts の tastePlane。
  // word は軸の言葉で、width は幅、scale は拡大の上限。inset は面の端から矢印の先まで、aside は矢印の線から軸の言葉まで、clear は軸の言葉から丸まで、apart は隣り合う丸どうしのすき間。
  // arrow は矢印の線の太さ line と、先の長さ head。point は、選べる場所を示す点の直径、near は丸を離すと収まる場所と、触れている場所の点の直径。
  // hold は触れている丸に足す直径。reach は、丸をつかめる範囲が丸の外へ広がる長さ。play は、つかんだ丸を動かすスクロールの四方の遊びで、何度動かしても端に着かない長さ。
  // behind は、真ん中にほかの人の丸があるときに、未記録の丸を右と下へずらす長さ（丸の直径に対する比）。names は丸の中の名前で、most は行数の上限、least はどの行にも入れる文字数、margin は丸の縁までの左右のすき間、scale は拡大の上限。
  tasteMap: {
    word: { width: 26, scale: 1.6 },
    inset: 16, aside: 12, clear: 2, apart: 3, arrow: { line: 2, head: 6 }, point: 8, near: 18, hold: 8, reach: 10, play: 10000, behind: 0.4,
    names: { most: 3, least: 3, margin: 3, scale: 1.23 },
  },
  // 味わいの傾向の大きさ（pt）。figure は図、mark は一覧の小さな印で、side は一辺、centers は 3 つの行（か列）の中心、disc は丸の直径、point は選んだことのない所の点の直径。
  // line は図の軸の線の太さで、線は図の一辺の長さを持ち、端の丸の外まで伸びる。wordScale は軸の言葉の拡大の上限で、幅 375 の画面の引き出しに収まる値。
  tasteHistory: {
    figure: { side: 176, centers: [33, 88, 143], disc: 44, point: 8 },
    mark: { side: 36, centers: [6, 18, 30], disc: 10, point: 3 },
    line: 1.5, wordScale: 1.4,
  },
  // 味わいの小さな印の大きさ（pt）。side は一辺、radius は地の角丸、half と line は線の半分の長さと太さで、線は端の丸の外まで伸びる。centers は 3 つの行（か列）の中心、disc は丸の直径。
  tasteMark: { side: 28, radius: 7, half: 12, line: 1.5, centers: [8, 14, 20], disc: 8 },
  // 招待の回答を待っている人の名前に添える 3 つの点。size は直径、gap は間、low は薄いときの不透明度、
  // period は 1 周の長さ（ミリ秒）、lag は点ごとの遅れ（1 周に対する比）。
  waiting: { size: 5, gap: 4, low: 0.3, period: 1400, lag: 1 / 7 },
  // QR コードの大きさ（pt）と色。side は地の板の一辺、inset は板の内側の余白。板の角丸は面と同じ。
  // 暗い表示でも、濃いますと明るい地の向きを変えない（逆にすると読み取れないカメラがある）ので、明暗で同じ色を使う。
  qr: { side: 248, inset: 20, plate: '#FCFAF7', module: '#22150D' },
  // 吹き出しの大きさ（pt）。gap は指すものから矢印の先まで、arrow は矢印の幅と高さと先の丸みと、根元を本体に沈める長さ、inset は文の上下の余白、between は文と閉じる印の間。from は、現れ始めるときの大きさの倍率。
  // corner は、矢印の真ん中から本体の端までの、いちばん短い長さ。read は、文を読めるだけの長さ（ミリ秒）。
  tip: { gap: 3, arrow: { width: 18, height: 9, radius: 2, root: 1 }, inset: 10, between: 10, from: 0.8, corner: 23, read: 3000 },
  radius,
  roastColors,
  typography,
  maxFontScale,
  // button は主ボタンと提案を反映するボタン、touch は押せる大きさの下限で、上端の行・投目の行・人の名前の高さも同じ。
  // condition・field・card・total は、条件の数字 1 つ・文字と選択の欄・タイマーの条件と目安の面・総抽出時間の面の高さ。chooserRow は使う豆の行の高さ。
  // fieldInset は、標準の文字で欄の名前と 1 行の値が上下の中央に収まる余白。大きな文字では中身に合わせて伸びる。
  // pourHead は投目の列の名前の行の高さ、pourNumber は投目の番号の列の幅、pourInset は投目の数字の左の余白、finish は「落ち切り」の幅、side は「提案を使う」と「消す」の幅、dot は投目の印の丸の直径、dotCurrent はいまの投の丸の幅、leading は一覧の行の左の目印の列の幅（名前までのすき間を含む）、date と fact は一覧の行の 2 行目の、日付と数字の列の幅。
  // drawerPeek は、引き出しを開いたときに右に残る、後ろの画面の幅。
  // googleMark は「Google で続ける」の、Google の印。
  // iconMark は文字に添える印、iconSmall は面と行の中の印、iconEdit は一覧の行の右端の、直す印、icon は操作のアイコン、iconLarge は空の画面の印。
  // tapSlop は、用意の円と引き出しの右の帯で、押した所から離した所までがこれを超えたら押したことにしない長さ。
  // roastSwatch は選択欄の、roastSwatchLarge は一覧の、焙煎度の色の見本の丸の直径。
  size: {
    touch: 44, drawerPeek: 60, button: 56, condition: 76, field: 64, fieldInset: 10, card: 152, total: 128, chooserRow: 56, row: 66,
    pourHead: 28, pourNumber: 50, pourInset: 14, finish: 116, side: 144, dot: 8, dotCurrent: 24, leading: 44, date: 76, fact: 46,
    flag: 28, googleMark: 22, iconMark: 14, iconSmall: 18, iconEdit: 20, icon: 22, iconLarge: 56,
    roastSwatch: 14, roastSwatchLarge: 24, tapSlop: 10,
  },
  borderWidth: { regular: 1 },
  // appleButtonFill は、標準の Apple のボタンが、枠の高さのうち面を描く割合。残りは、上下に同じだけ空く。割合は大きいボタンほど小さい（0.94〜0.955）ので、文字が標準でも最大でも、見える面と Google のボタンの高さの差が 0.5pt に収まる値にする。
  appleButtonFill: 0.94,
  // pressed は、アイコンだけと文字だけのボタン（「視差効果を減らす」では端の丸いボタンも）を押しているあいだの薄さ。ガラスのボタンには使わない。
  // header は、上端の行の後ろに敷く背景色の濃さ。後ろを通る本文が透けても、見出しが読める値にする。
  opacity: { pressed: 0.6, resting: 1, hidden: 0, header: 0.8 },
  // spring は、丸が移るときや、押したボタンが戻るときなど、動きのすべてに使うばね（Animated.spring の stiffness・damping・mass）。行き過ぎが目に見えない硬さで、0.3 秒ほどで止まる。
  // flight は、味わいを確定して選んだ丸が次の一杯の用意へ飛ぶばね。rest の 2 つは、着いたとみなす残りの距離（全体に対する比）と速さ（1 秒あたり）。
  // tone は、味わいの丸と、その中の名前と、軸の言葉の色が変わる長さ（ミリ秒）。
  // press は、無地の端の丸いボタンが押しているあいだに縮む大きさの倍率と、縮む長さ（ミリ秒）。離すと spring で戻る。
  // fade は、面や文字やガラスがその場で消えたり現れたりする長さと、下から出る面の中身が横に替わる長さ（ミリ秒）。
  // wait は、処理や読み込みが始まってから回る印を出すまでの間（ミリ秒）。これより早く終われば、待たせていると見せない。
  // pulse は、招待を作っている間に QR の見本が薄くなり、また戻る片道の長さ（ミリ秒）、pulseLow はその薄さ。
  motion: {
    spring: { stiffness: 260, damping: 30, mass: 1 },
    flight: { stiffness: 180, damping: 26, mass: 1, restDisplacementThreshold: 0.005, restSpeedThreshold: 0.1 },
    tone: 150,
    press: { scale: 0.97, duration: 100 },
    fade: 200,
    wait: 400,
    pulse: 800,
    pulseLow: 0.5,
  },
  // stackFontScale 以上の文字の倍率では行の中身を縦に積む。
  // nameFitLength は、大きな文字で名前を語の間でだけ分けて縮めるときの、1 行の文字数の上限。これより長い行になる名前は縮めず、標準の禁則で折り返す（縮めて標準の大きさを下回らないように）。
  layout: { stackFontScale: 1.4, nameFitLength: 12 },
} as const;

type Theme = typeof shared & { colors: ThemeColors; shadows: typeof lightShadows; scheme: 'light' | 'dark' };
export type TextTone = 'text' | 'textMuted' | 'accent' | 'onAccent' | 'onPrimary' | 'selectedMuted' | 'danger' | 'onDanger' | 'disabledText' | 'tickMajor' | 'onTip' | 'onGoogle';

export const themes: Record<'light' | 'dark', Theme> = {
  light: { ...shared, colors: lightColors, shadows: lightShadows, scheme: 'light' },
  dark: { ...shared, colors: darkColors, shadows: darkShadows, scheme: 'dark' },
};
