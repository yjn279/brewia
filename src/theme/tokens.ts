import type { TextStyle } from 'react-native';
import type { RoastId } from '../domain/choices';

// 明るい表示は温かい白の地にエスプレッソの焦げ茶、暗い表示は茶黒の地にクリーム色。
// 面（surface）は押せるものだけが持つ。濃い色（primary）は選択と主ボタン、銅色（accent）は提案・いま注いでいる最中だけに使う。味わいは tasteColors の 9 色で表す。
const lightColors = {
  background: '#FFFCF8',
  // surfacePressed は押しているあいだの面。
  surface: '#F4EDE3',
  surfacePressed: '#E9DFD1',
  text: '#2B1A11',
  // textMuted は名前と単位。
  textMuted: '#746357',
  primary: '#2B1A11',
  onPrimary: '#FFF8F0',
  // selectedMuted は、選んだ面（primary）の上の名前・単位・取り消しの印。
  selectedMuted: '#CDBCAE',
  accent: '#AD4C18',
  onAccent: '#FFF8F0',
  // accentSurface は提案を反映するボタンの面、accentFaint はその中の味わいの小さな印の、選んでいない粒。
  accentSurface: '#FAE8DB',
  accentFaint: '#E5BFA4',
  disabledSurface: '#EFE6DB',
  disabledText: '#746357',
  // tab は選んでいないタブ。
  tab: '#968577',
  // tick はダイヤルの目盛り、tickMajor は数字を添える太い目盛りと、味わいを消す印。
  tick: '#CCBDAE',
  tickMajor: '#8D7B6D',
  // faint は味わいの小さな印の、選んでいない粒。tasteGoal は、味わいの真ん中（どちらもちょうどいい）の点。
  faint: '#DCCFC1',
  tasteGoal: '#FFF8F0',
  danger: '#A3352B',
} as const;

type ThemeColors = { [Key in keyof typeof lightColors]: string };

const darkColors: ThemeColors = {
  background: '#15100C',
  surface: '#2A2019',
  surfacePressed: '#3A2D23',
  text: '#F6ECE1',
  textMuted: '#B7A698',
  primary: '#F2E4D4',
  onPrimary: '#24160E',
  selectedMuted: '#6E5B4E',
  accent: '#EC9A5E',
  onAccent: '#24130A',
  accentSurface: '#3B2517',
  accentFaint: '#74503A',
  disabledSurface: '#241B15',
  disabledText: '#A89789',
  tab: '#85766A',
  tick: '#58493E',
  tickMajor: '#9A897B',
  faint: '#4B3D33',
  tasteGoal: '#FFF8F0',
  danger: '#F0A08F',
};

// 味わいの 9 色。行は上から濃い・ちょうどいい・薄い、列は左から酸味・ちょうどいい・苦味。
// CIELAB の L* が、縦にも横にも等間隔に変わる（docs/app.md の「味わいの色」）。
const lightTasteColors = [
  ['#B04221', '#893F19', '#66391F'],
  ['#EC6E3B', '#C26A37', '#9D613A'],
  ['#FFB27C', '#E4A271', '#C8926C'],
] as const;
const darkTasteColors = [
  ['#BF4F2D', '#994B23', '#764325'],
  ['#F47B4A', '#CD7442', '#AA6A40'],
  ['#FFBE8E', '#EAAC7B', '#D09B74'],
] as const;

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

// hair は組の中の面のすき間、sm は近い組の間、lg は面の内側と組の間、edge は画面の左右、xl は離れた組の間。
const space = { none: 0, hair: 2, xs: 4, sm: 8, md: 12, lg: 16, edge: 20, xl: 24, xxl: 32 } as const;
// inner は組の割れ目の角、outer は組の外側の角、full はボタンと印。
const radius = { none: 0, inner: 4, outer: 20, full: 999 } as const;

// iOS の標準書体を使う。大きさは 120・32・17・13 の 4 段階。階層は大きさと余白で作り、太めは名前と操作の文字に絞る。
// clock の行の高さは、数字が上下の中央に来る大きさで、面の高さ（size.clock）からはみ出す分を負の余白で消す。
// 数字は等幅にする。figure だけは、1 つずつ離れて並ぶので等幅にせず、左端を上の名前とそろえる。
const typography = {
  clock: { fontSize: 120, lineHeight: 144, marginVertical: -2, fontWeight: '300', fontVariant: ['tabular-nums'], letterSpacing: -3 },
  title: { fontSize: 32, lineHeight: 44, fontWeight: '700' },
  figure: { fontSize: 32, lineHeight: 38, fontWeight: '400', marginLeft: -1 },
  body: { fontSize: 17, lineHeight: 24, fontWeight: '400' },
  label: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
  button: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
  number: { fontSize: 17, lineHeight: 24, fontWeight: '400', fontVariant: ['tabular-nums'] },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400', fontVariant: ['tabular-nums'] },
  overline: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
} satisfies Record<string, TextStyle>;

export type TypographyName = keyof typeof typography;

// 文字の拡大の上限（端末の設定に対する倍率）。0 は上限なし。
// 本文は端末の設定に従い、時計・数字・見出し・名前は面に収まる範囲で止める。ボタンは高さを変えずに 1 行で収まるところで止める。
const maxFontScale: Record<TypographyName, number> = {
  clock: 1,
  title: 1.5,
  figure: 1.4,
  body: 0,
  label: 0,
  button: 2,
  number: 2,
  caption: 2,
  overline: 0,
};

// 意味とアイコンの対応。1 つの意味には全画面で同じ 1 つを使う。値は SF Symbols の名前で、coffeeBean だけは SF Symbols にないため Icon が描くコーヒー豆。
const icons = {
  timer: 'timer',
  records: 'cup.and.saucer',
  beans: 'coffeeBean',
  pourStart: 'play.fill',
  pourEnd: 'pause.fill',
  finish: 'stop.fill',
  addPerson: 'person.badge.plus',
  share: 'square.and.arrow.up',
  delete: 'trash',
  selected: 'checkmark',
  keep: 'equal.circle',
  close: 'xmark',
  clear: 'xmark.circle.fill',
  up: 'arrow.up',
  down: 'arrow.down',
  decrease: 'minus',
  increase: 'plus',
  blocked: 'nosign',
  back: 'chevron.left',
  choose: 'chevron.up.chevron.down',
  self: 'person.crop.circle',
  help: 'questionmark.circle',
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
  // 味わいの図の大きさ（pt）。beads は粒の並び（意味は src/components/taste.ts の TasteBeads）で、正方形の一辺が side のときの値。touch は触れている粒の倍率、goal は真ん中の点の直径。
  // axis は軸の言葉で、width は言葉の幅、gap は粒までのすき間、scale は拡大の上限。
  // tag は名前の札で、gap は札のすき間、width・chosenWidth はほかの粒と選んだ粒の上で札を並べる幅、bead は札を置く粒の直径の下限、scale は拡大の上限。
  tasteMap: {
    beads: { side: 328, even: 104, evenCenters: [52, 164, 276], sizes: [[150, 84, 52], [84, 66, 44], [52, 44, 36]], centers: [[75, 201, 282], [42, 164, 286], [46, 127, 253]] },
    touch: 1.08, goal: 12,
    axis: { width: 26, gap: 8, scale: 1.6 },
    tag: { paddingHorizontal: 9, paddingVertical: 2, gap: 3, width: 84, chosenWidth: 118, bead: 66, scale: 1.23 },
  },
  // 味わいの小さな印の大きさ（pt）。名前の意味は tasteMap と同じ。
  tasteMark: {
    beads: { side: 28, even: 5, evenCenters: [4, 14, 24], sizes: [[14, 6, 4], [6, 5, 3.5], [4, 3.5, 3]], centers: [[7, 18, 25], [3, 14, 25], [3, 10, 21]] },
    goal: 4,
  },
  // これまでの味わいの図と、一覧に添えるその小さな印の大きさ（pt）。side は粒を並べる正方形の一辺、centers は 3 つの行（か列）の中心。
  // 粒の直径は、一度も選んでいなければ least、いちばん多く選んだ味わいで most。goal は真ん中の点の直径で、真ん中の粒が goalFrom 以上のときだけ出す。
  tasteHistory: { side: 256, centers: [43, 128, 213], least: 10, most: 82, goal: 12, goalFrom: 36 },
  tasteHistoryMark: { side: 28, centers: [4, 14, 24], least: 3, most: 9 },
  // 招待を出しているあいだ、人を足すボタンに並ぶ 3 つの点。size は直径、gap は間、width はボタンの幅、low は薄いときの不透明度、
  // period は 1 周の長さ（ミリ秒）、lag は点ごとの遅れ（1 周に対する比）。
  waiting: { size: 5, gap: 4, width: 80, low: 0.3, period: 1400, lag: 1 / 7 },
  // QR コードの大きさ（pt）と色。side は地の板の一辺、inset は板の内側の余白、radius は板の角丸。
  // 暗い表示でも、濃いますと明るい地の向きを変えない（逆にすると読み取れないカメラがある）ので、明暗で同じ色を使う。
  qr: { side: 248, inset: 20, radius: 28, plate: '#FFFCF8', module: '#2B1A11' },
  // 案内の大きさ（pt）。dot・dotCurrent はページの点と、いまのページの点の直径、dotGap は点の間。
  // gap は 1 文と部品の間で、conditions は条件の数字がタイマーと同じ高さに来る値、clock は時計の余白の分を詰めた値、least は画面が低いときの下限。
  // hint は触れることを示すふくらみで、scale は大きさ、after はページに着いてからの間、every は繰り返しの間（ミリ秒）。arrival は、一緒に飲んだ人の札が現れる間（ミリ秒）。
  guide: { dot: 6, dotCurrent: 10, dotGap: 8, gap: { conditions: 150, clock: 24, part: 48, least: 24 }, hint: { scale: 1.04, after: 800, every: 3000 }, arrival: 400 },
  radius,
  roastColors,
  typography,
  maxFontScale,
  // button は主ボタン、touch は押せる大きさの下限で、投目の行・人の名前・見出しの行・下のタブの帯の高さも同じ。
  // condition・field・clock は、条件・文字と選択の欄・時計の面の高さ。fieldInset は、標準の文字で欄の名前と 1 行の値が上下の中央に収まる余白。apply は提案を反映するボタン。大きな文字では中身に合わせて伸びる。clockTop は画面の上端から時計の面までの余白。
  // pourNumber は投目の番号の列の幅、pourInset は投目の数字の面の内側の左の余白、finish は「終了」の幅、leading は一覧の行の左の目印の列の幅（名前までのすき間を含む）、fact は記録の一覧の数字の列の幅。
  // iconMark は文字に添える印、iconSmall は面と行の中の印、iconClear は味わいを消す印、icon は操作のアイコン、iconTab は下のタブ、iconLarge は空の画面の印。liveDot は注いでいる投目の点。
  // roastSwatch は選択欄の、roastSwatchLarge は一覧の、焙煎度の色の見本の丸の直径。
  size: {
    touch: 44, button: 56, condition: 80, field: 64, fieldInset: 10, clock: 140, clockTop: 30, apply: 52, row: 66,
    pourNumber: 42, pourInset: 14, finish: 116, leading: 44, fact: 56,
    iconMark: 14, iconSmall: 18, iconClear: 20, icon: 22, iconTab: 26, iconLarge: 56, liveDot: 10,
    roastSwatch: 14, roastSwatchLarge: 24,
  },
  borderWidth: { regular: 1 },
  // pressed は、アイコンだけと文字だけのボタン（「視差効果を減らす」では端の丸いボタンも）を押しているあいだの薄さ。
  opacity: { pressed: 0.6, resting: 1, hidden: 0 },
  // tasteSpring は味わいの図の粒の位置と大きさを、tastePop は選んだ粒の大きさを動かすばね（Animated.spring の stiffness・damping・mass）。どちらも 0.5 秒ほどで止まり、tastePop のほうがよく弾む。
  // flight は、味の評価を終えて選んだ粒が次の一杯の用意へ飛ぶばね。rest の 2 つは、着いたとみなす残りの距離（全体に対する比）と速さ（1 秒あたり）。
  // tasteWord は、軸の言葉の色が変わる長さ（ミリ秒）。
  // press は、端の丸いボタンが押しているあいだに縮む大きさの倍率と、縮む長さ（ミリ秒）。離すと tastePop で戻る。
  // fade は、計測に入るときなどに、面や文字がその場で薄れて消えたり現れたりする長さ（ミリ秒）。appearFrom は、あとから加わったものが現れ始めるときの大きさの倍率。
  // wait は、処理や読み込みが始まってから回る印を出すまでの間（ミリ秒）。これより早く終われば、待たせていると見せない。
  // pulse は、招待を作っている間に QR の見本が薄くなり、また戻る片道の長さ（ミリ秒）、pulseLow はその薄さ。
  motion: {
    tasteSpring: { stiffness: 260, damping: 22, mass: 1 },
    tastePop: { stiffness: 260, damping: 17, mass: 1 },
    flight: { stiffness: 180, damping: 22, mass: 1, restDisplacementThreshold: 0.005, restSpeedThreshold: 0.1 },
    tasteWord: 150,
    press: { scale: 0.97, duration: 100 },
    fade: 200,
    appearFrom: 0.8,
    wait: 400,
    pulse: 800,
    pulseLow: 0.5,
  },
  // stackFontScale 以上の文字の倍率では行の中身を縦に積む。
  // nameFitLength は、大きな文字で名前を語の間でだけ分けて縮めるときの、1 行の文字数の上限。これより長い行になる名前は縮めず、標準の禁則で折り返す（縮めて標準の大きさを下回らないように）。
  layout: { stackFontScale: 1.4, nameFitLength: 12 },
} as const;

type Theme = typeof shared & { colors: ThemeColors; tasteColors: readonly (readonly string[])[]; scheme: 'light' | 'dark' };
export type TextTone = 'text' | 'textMuted' | 'accent' | 'onAccent' | 'onPrimary' | 'selectedMuted' | 'danger' | 'disabledText' | 'tab' | 'tickMajor';

export const themes: Record<'light' | 'dark', Theme> = {
  light: { ...shared, colors: lightColors, tasteColors: lightTasteColors, scheme: 'light' },
  dark: { ...shared, colors: darkColors, tasteColors: darkTasteColors, scheme: 'dark' },
};
