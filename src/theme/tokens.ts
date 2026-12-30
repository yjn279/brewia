import type { TextStyle } from 'react-native';
import type { RoastId } from '../domain/choices';

// 地はごくわずかに温かみのある灰色、面は白。暗い表示では、どちらも黒に近い灰色。
// 面（surface）は押せるものだけが持つ。茶色（primary）は選択と主ボタン、銅色（accent）は淹れたコーヒーが示すこと（いま注いでいる投目、飲んだ味わい、そこから出る提案）だけに使う。
// 蛍光ペンの黄（tip）は、初めての操作を教える吹き出しだけに使い、ほかのどの色とも紛れないようにする。
const lightColors = {
  background: '#F4F2F1',
  // surfacePressed は押しているあいだの面と、味わいの小さな印の地と、これまでの味わいの、選んだことのないます。
  surface: '#FFFFFF',
  surfacePressed: '#E6E1DE',
  // surfaceTint は、茶色を付けないガラスのボタン（「終了」と絞り込み）に付ける色。surface を不透明度 0.6 にしたもの。
  surfaceTint: '#FFFFFF99',
  // separator は面の中の行を分ける線。
  separator: '#E3DEDB',
  text: '#231A16',
  // textMuted は名前と単位。
  textMuted: '#6B605A',
  primary: '#4F2F1F',
  onPrimary: '#FFFFFF',
  // selectedMuted は、茶色の面（primary）の上の名前・単位・取り消しの印。
  selectedMuted: '#D8C8BE',
  accent: '#A5430E',
  onAccent: '#FFFFFF',
  // accentSurface は提案を反映するボタンの面。accentFaint は、味わいの図のほかの人の丸と、これまでの味わいの、いちばんうすいます。
  accentSurface: '#FBE9DF',
  accentFaint: '#E3BCA4',
  disabledSurface: '#E7E2DF',
  disabledText: '#675C56',
  // faintIcon は、一覧の、国旗のない行のうすい豆のアイコン。
  faintIcon: '#8A7F79',
  // tick はダイヤルの目盛りと、未記録の味わいの印の線、tickMajor は数字を添える太い目盛り、味わいの図と印の線。
  tick: '#C9C1BC',
  tickMajor: '#857A74',
  // faint は、味わいの図の未記録の丸。
  faint: '#D6CFCB',
  danger: '#B3261E',
  // onDanger は危険色の面の上の文字と印。
  onDanger: '#FFFFFF',
  // onTip は吹き出しの文と閉じる印。
  tip: '#FFD25E',
  onTip: '#2B1A11',
  // google は Google でログインするボタンの面と文字。Google の決まりにある、明暗のどちらでも使える配色。
  google: '#F2F2F2',
  onGoogle: '#1F1F1F',
} as const;

type ThemeColors = { [Key in keyof typeof lightColors]: string };

const darkColors: ThemeColors = {
  background: '#0F0E0D',
  surface: '#1C1A19',
  surfacePressed: '#322F2D',
  surfaceTint: '#1C1A1999',
  separator: '#393533',
  text: '#F5F1EF',
  textMuted: '#ACA39E',
  primary: '#8C5B3C',
  onPrimary: '#FFFFFF',
  selectedMuted: '#F5EEE9',
  accent: '#F09A5C',
  onAccent: '#24130A',
  accentSurface: '#3A2417',
  accentFaint: '#74503A',
  disabledSurface: '#2A2726',
  disabledText: '#A89F9A',
  faintIcon: '#857C77',
  tick: '#554E4A',
  tickMajor: '#968C87',
  faint: '#4A4441',
  danger: '#FF9A8B',
  onDanger: '#2A0B07',
  tip: '#FFD25E',
  onTip: '#24160E',
  google: '#F2F2F2',
  onGoogle: '#1F1F1F',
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

// 本文は 2 つの間で並べる。sm は同じ話の面どうしと、見出し語と中身の間、xl は話が変わる所。sm は上端の行の上下と、右に並ぶボタンの間にも使う。
// hair は名前と値のような文字の行間、xs は面の端から、行の中の塗りまで、md は下の帯の中と、投目のグラフとその左の欄の間と、行の中の印と文字の間、lg は面の内側、edge は画面の左右。
const space = { none: 0, hair: 2, xs: 4, sm: 8, md: 12, lg: 16, edge: 20, xl: 24 } as const;
// どの面も、四隅を同じ丸みにする。surface は面、fill は面の中の行の塗りと、これまでの味わいのます、full はボタンと印。
const radius = { surface: 20, fill: 16, full: 999 } as const;

// iOS の標準書体を使う。大きさは 120・32・17・13 の 4 段階。階層は大きさと余白で作り、太めは名前と操作の文字に絞る。
// clock の行の高さは、数字が切れずに上下の中央に来る、書体の高さより大きい値にし、面の高さ（size.clock）からはみ出す分を負の余白で消す。
// 数字は等幅にする。figure だけは、1 つずつ離れて並ぶので等幅にせず、左端を上の名前とそろえる。
// google は「Google で続ける」の文字で、上に並ぶ標準の Apple のボタンの文字と、大きさと太さをそろえる。
// flag は一覧の行の左に置く国旗の絵文字。文字ではなく印なので、4 段階に含めず、文字が大きくても大きさを変えない。
const typography = {
  clock: { fontSize: 120, lineHeight: 144, marginVertical: -6, fontWeight: '300', fontVariant: ['tabular-nums'], letterSpacing: -3 },
  figure: { fontSize: 32, lineHeight: 38, fontWeight: '400', marginLeft: -1 },
  body: { fontSize: 17, lineHeight: 24, fontWeight: '400' },
  label: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
  button: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
  google: { fontSize: 23, lineHeight: 30, fontWeight: '500' },
  number: { fontSize: 17, lineHeight: 24, fontWeight: '400', fontVariant: ['tabular-nums'] },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400', fontVariant: ['tabular-nums'] },
  overline: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  flag: { fontSize: 28, lineHeight: 36 },
} satisfies Record<string, TextStyle>;

export type TypographyName = keyof typeof typography;

// 文字の拡大の上限（端末の設定に対する倍率）。0 は上限なし。
// 本文は端末の設定に従い、時計・数字・名前は面に収まる範囲で止める。ボタンと上端の見出し（button）は、高さを変えずに 1 行で収まるところで止める。
// ログインのボタン（google）は、高さも同じ倍率で変え、画面の幅に 1 行で収まるところで止める。
const maxFontScale: Record<TypographyName, number> = {
  clock: 1,
  figure: 1.4,
  body: 0,
  label: 0,
  button: 2,
  google: 1.5,
  number: 2,
  caption: 2,
  overline: 2,
  flag: 1,
};

// 意味とアイコンの対応。1 つの意味には全画面で同じ 1 つを使う。値は SF Symbols の名前で、coffeeBean だけは SF Symbols にないため Icon が描くコーヒー豆。
const icons = {
  records: 'cup.and.saucer',
  beans: 'coffeeBean',
  pourStart: 'play.fill',
  pourEnd: 'pause.fill',
  finish: 'stop.fill',
  addPerson: 'person.badge.plus',
  share: 'square.and.arrow.up',
  delete: 'trash',
  selected: 'checkmark',
  close: 'xmark',
  clear: 'xmark.circle.fill',
  up: 'arrow.up',
  down: 'arrow.down',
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
  // タイマーの投目のグラフの大きさ（pt）。置き方は src/features/timer/graph.ts。
  // aside はグラフの左の欄の幅、most はグラフのいちばん高い高さ。label は数字の行の高さ、labelScale は数字の拡大の上限、plot は折れ線を描くいちばん低い高さ、band は帯の高さ、mark は帯のいちばん狭い幅と、線と数字の間。
  // line は線の太さで、planned は予定、poured は進んだ所、now は、いまの位置から時間の軸までの縦の線。dot は、いまの位置の点の直径。apart は、時刻どうしと、累計湯量か番号どうしの、いちばん狭い間。
  pourGraph: { aside: 132, most: 240, label: 18, labelScale: 1.4, plot: 68, band: 24, mark: 3, line: { planned: 2, poured: 4, now: 1.5 }, dot: 12, apart: { time: 8, water: 4 } },
  // これまでの味わいの大きさ（pt）。tile はますの一辺、mark は、一覧の小さな印の、ますの間と角の丸み。
  tasteHistory: { tile: 72, mark: { gap: 3, radius: 2.5 } },
  // 味わいの小さな印の大きさ（pt）。side は一辺、radius は地の角丸、half と line は線の半分の長さと太さで、線は端の丸の外まで伸びる。centers は 3 つの行（か列）の中心、disc は丸の直径。
  tasteMark: { side: 28, radius: 7, half: 12, line: 1.5, centers: [8, 14, 20], disc: 8 },
  // 招待の回答を待っている人の名前に添える 3 つの点。size は直径、gap は間、low は薄いときの不透明度、
  // period は 1 周の長さ（ミリ秒）、lag は点ごとの遅れ（1 周に対する比）。
  waiting: { size: 5, gap: 4, low: 0.3, period: 1400, lag: 1 / 7 },
  // QR コードの大きさ（pt）と色。side は地の板の一辺、inset は板の内側の余白、radius は板の角丸。
  // 暗い表示でも、濃いますと明るい地の向きを変えない（逆にすると読み取れないカメラがある）ので、明暗で同じ色を使う。
  qr: { side: 248, inset: 20, radius: 28, plate: '#FFFFFF', module: '#231A16' },
  // 吹き出しの大きさ（pt）。gap は指すものから矢印の先まで、arrow は矢印の幅と高さと先の丸みと、根元を本体に沈める長さ、inset は文の上下の余白、between は文と閉じる印の間。from は、現れ始めるときの大きさの倍率。
  // corner は、矢印の真ん中から本体の端までの、いちばん短い長さ。read は、文を読めるだけの長さ（ミリ秒）。
  tip: { gap: 3, arrow: { width: 18, height: 9, radius: 2, root: 1 }, inset: 10, between: 10, from: 0.8, corner: 23, read: 3000 },
  radius,
  roastColors,
  typography,
  maxFontScale,
  // button は主ボタン、touch は押せる大きさの下限で、上端の行・タイマーの豆とプリセット・投目の行・提案を反映するボタン・人の名前の高さも同じ。
  // condition・field・clock は、条件とマイページとゲストの名前・文字と選択の欄・時計と総抽出時間の面の高さ。conditionClear は、条件を未入力に戻す印の押せる高さで、面の真ん中を、もう一度押して数字を打つために残す長さ。clockInset は、時計と総抽出時間の数字の左右に空ける幅で、上端の丸いボタンと、未入力に戻す印に数字が掛からない長さ。fieldInset は、標準の文字で欄の名前と 1 行の値が上下の中央に収まる余白。大きな文字では中身に合わせて伸びる。
  // pourNumber は投目の番号の列の幅、pourInset は投目の数字の左の余白、finish は「終了」の幅、choiceName は名前と値を 1 行に並べる面の名前の列の幅（いちばん長い「プリセット」が入る長さ）、leading は一覧の行の左の目印の列の幅（名前までのすき間を含む）、date と fact は一覧の行の 2 行目の、日付と数字の列の幅。
  // googleMark は「Google で続ける」の、Google の印。
  // iconMark は文字に添える印、iconSmall は面と行の中の印、iconEdit は一覧の行の右端の、直す印、icon は操作のアイコン、iconLarge は空の画面の印。
  // roastSwatch は選択欄の、roastSwatchLarge は一覧の、焙煎度の色の見本の丸の直径。
  size: {
    touch: 44, button: 56, condition: 80, conditionClear: 36, field: 64, fieldInset: 10, clock: 132, clockInset: 48, row: 66,
    pourNumber: 42, pourInset: 14, finish: 116, choiceName: 61, leading: 44, date: 76, fact: 46,
    googleMark: 22, iconMark: 14, iconSmall: 18, iconEdit: 20, icon: 22, iconLarge: 56,
    roastSwatch: 14, roastSwatchLarge: 24,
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

type Theme = typeof shared & { colors: ThemeColors; scheme: 'light' | 'dark' };
export type TextTone = 'text' | 'textMuted' | 'accent' | 'onAccent' | 'onPrimary' | 'selectedMuted' | 'danger' | 'onDanger' | 'disabledText' | 'faintIcon' | 'tickMajor' | 'onTip' | 'onGoogle';

export const themes: Record<'light' | 'dark', Theme> = {
  light: { ...shared, colors: lightColors, scheme: 'light' },
  dark: { ...shared, colors: darkColors, scheme: 'dark' },
};
