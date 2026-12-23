import type { TextStyle } from 'react-native';
import type { RoastId } from '../domain/choices';

// 明るい表示: ミルクのような温かい白を地に、エスプレッソの焦げ茶の文字、キャラメルの強調。
// 面（surface）は地（background）より明るく、入力欄の中は地と同じ色にして、面の上の欄をくぼみとして見分ける（暗い表示も同じ）。
const lightColors = {
  background: '#F0E9E0',
  surface: '#FFFDFA',
  text: '#211813',
  textMuted: '#6B5D52',
  border: '#8F7E70',
  divider: '#E6DED4',
  // faint は味わいの小さな印の、選んでいない粒。accentFaint は、提案を反映するボタンの中の印での同じ粒。
  faint: '#DCCFC1',
  accentFaint: '#E5BFA4',
  accent: '#97541F',
  primary: '#97541F',
  onPrimary: '#FFFAF4',
  danger: '#A3352B',
  warning: '#7A5000',
  disabledSurface: '#E2D9CE',
  disabledText: '#675A4F',
  // tick はダイヤルの目盛り、tickMajor は数字を添える太い目盛りと、値を消す印。
  tick: '#CCBDAE',
  tickMajor: '#8D7B6D',
  // tasteGoal は、味わいの真ん中（どちらもちょうどいい）の点。
  tasteGoal: '#FFF8F0',
} as const;

type ThemeColors = { [Key in keyof typeof lightColors]: string };

// 暗い表示: 深い茶黒を地に、クレマの色の文字。強調と主ボタンは明るいキャラメルにし、主ボタンの文字は地の色にする。
// 暗い地では中間の明るさの文字が沈んで見えるので、押せないボタンの文字は無効の面との差を明るい表示より大きく取る。
const darkColors: ThemeColors = {
  background: '#14100D',
  surface: '#261F1A',
  text: '#F3ECE4',
  textMuted: '#B6A799',
  border: '#7F6F62',
  divider: '#2E2620',
  faint: '#4B3D33',
  accentFaint: '#74503A',
  accent: '#D9A574',
  primary: '#D9A574',
  onPrimary: '#1A120C',
  danger: '#F0A08F',
  warning: '#E3BE74',
  disabledSurface: '#29211C',
  disabledText: '#BBAC9E',
  tick: '#58493E',
  tickMajor: '#9A897B',
  tasteGoal: '#FFF8F0',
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
// 明暗の表示で同じ色を使い、見本には border の細い輪郭を付けて暗い地でも見分ける。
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

// 余白は 4 の倍数の 5 段階。
const space = { none: 0, xs: 4, sm: 8, lg: 16, xl: 24, xxl: 32 } as const;
// 角丸は、面と入力欄の md と、ボタンと印の full の 2 種類。
const radius = { md: 12, full: 999 } as const;

// iOS の標準書体を使う。大きさは 88・28・17・13 の 4 段階、太さは標準（400）と太め（600）の 2 種類。
// 階層は大きさと余白で作り、太めは名前と操作の文字に絞る。数字は等幅にする。
const regular = '400';
const bold = '600';
const typography = {
  clock: { fontSize: 88, lineHeight: 96, fontWeight: regular, fontVariant: ['tabular-nums'], letterSpacing: -2 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: bold, letterSpacing: 0.2 },
  figure: { fontSize: 28, lineHeight: 34, fontWeight: regular, fontVariant: ['tabular-nums'] },
  body: { fontSize: 17, lineHeight: 24, fontWeight: regular },
  label: { fontSize: 17, lineHeight: 24, fontWeight: bold },
  number: { fontSize: 17, lineHeight: 24, fontWeight: regular, fontVariant: ['tabular-nums'] },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: regular },
  overline: { fontSize: 13, lineHeight: 18, fontWeight: bold, letterSpacing: 0.6 },
} satisfies Record<string, TextStyle>;

export type TypographyName = keyof typeof typography;

// 文字の拡大の上限（端末の設定に対する倍率）。0 は上限なし。
// 本文は端末の設定に従い、時計・数値・見出しは画面を占めすぎない範囲で止める。
const maxFontScale: Record<TypographyName, number> = {
  clock: 1.2,
  title: 1.5,
  figure: 1.4,
  body: 0,
  label: 0,
  number: 2,
  caption: 0,
  overline: 0,
};

// 意味とアイコンの対応。1 つの意味には全画面で同じ 1 つを使う。値は SF Symbols の名前で、coffeeBean だけは SF Symbols にないため Icon が描くコーヒー豆。
const icons = {
  timer: 'timer',
  records: 'cup.and.saucer',
  beans: 'coffeeBean',
  beanWeight: 'coffeeBean',
  waterWeight: 'drop',
  grind: 'dial.medium',
  waterTemp: 'thermometer.medium',
  duration: 'stopwatch',
  pours: 'list.number',
  pourStart: 'play.fill',
  pourEnd: 'pause.fill',
  finish: 'stop.fill',
  addPerson: 'person.badge.plus',
  share: 'square.and.arrow.up',
  waiting: 'hourglass',
  expired: 'clock.badge.xmark',
  edit: 'pencil',
  delete: 'trash',
  remove: 'minus.circle',
  saved: 'checkmark.circle',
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
  forward: 'chevron.right',
  choose: 'chevron.up.chevron.down',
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
  dial: { height: 76, radius: 20, gap: 10, side: 52, axis: 28, label: 46, labelScale: 1.4, minor: 11, half: 17, major: 24, line: 1.5, mark: { width: 3.5, height: 36 }, hold: 1, spare: 400 },
  // 味わいの図の大きさ（pt）。beads は粒の並び（意味は src/components/taste.ts の TasteBeads）で、正方形の一辺が side のときの値。touch は触れている粒の倍率、goal は真ん中の点の直径。
  // axis は軸の言葉で、width は言葉の幅、gap は粒までのすき間、scale は拡大の上限。
  // tag は名前の札で、gap は札のすき間、width・chosenWidth はほかの粒と選んだ粒の上で札を並べる幅、bead は札を置く粒の直径の下限、scale は拡大の上限、from は現れ始めの大きさ。
  tasteMap: {
    beads: { side: 328, even: 104, evenCenters: [52, 164, 276], sizes: [[150, 84, 52], [84, 66, 44], [52, 44, 36]], centers: [[75, 201, 282], [42, 164, 286], [46, 127, 253]] },
    touch: 1.08, goal: 12,
    axis: { width: 26, gap: 8, scale: 1.6 },
    tag: { paddingHorizontal: 9, paddingVertical: 2, gap: 3, width: 84, chosenWidth: 118, bead: 66, scale: 1.23, from: 0.8 },
  },
  // 味わいの小さな印の大きさ（pt）。名前の意味は tasteMap と同じ。
  tasteMark: {
    beads: { side: 28, even: 8, evenCenters: [4, 14, 24], sizes: [[14, 6, 4], [6, 5, 3.5], [4, 3.5, 3]], centers: [[7, 18, 25], [3, 14, 25], [3, 10, 21]] },
    goal: 4,
  },
  radius,
  roastColors,
  typography,
  maxFontScale,
  // icon は操作のアイコン、iconField は条件の項目の印、iconSmall は小さな数字に添える印、iconClear は値を消す印、iconLarge は空の画面の印。badge は番号の丸の直径の下限。
  // pourWater は投目の累計湯量の列の幅。
  // tasteDot は投目と状態の印の点、roastSwatch は焙煎度の色の見本の丸の直径。
  size: {
    touch: 44, control: 48, largeControl: 56, pourWater: 112, multiline: 120, icon: 22, iconField: 20, iconSmall: 15, iconClear: 20, iconLarge: 56, badge: 28,
    tasteDot: 6, roastSwatch: 14,
  },
  borderWidth: { none: 0, regular: 1 },
  // faded は期限の切れたもの、locked は味わいを書き換えられないときの、選んでいない粒の薄さ。
  opacity: { pressed: 0.6, resting: 1, hidden: 0, faded: 0.5, locked: 0.35 },
  // tasteSpring は味わいの図の粒の位置と大きさを、tastePop は選んだ粒の大きさを動かすばね（Animated.spring の stiffness・damping・mass）。どちらも 0.5 秒ほどで止まり、tastePop のほうがよく弾む。
  // tasteTint は、軸の言葉の色と真ん中の点の透明度が変わる長さ（ミリ秒）。
  // fade は、計測に入るときなどに、要素がその場で薄れて消えたり現れたりする長さ（ミリ秒）。
  // flash は、提案を反映した欄の輪郭が強調色から元に戻るまでの長さ（ミリ秒）。
  motion: {
    tasteSpring: { stiffness: 260, damping: 22, mass: 1 },
    tastePop: { stiffness: 260, damping: 17, mass: 1 },
    tasteTint: 150,
    fade: 200,
    flash: 600,
  },
  // stackFontScale 以上の文字の倍率では行の中身を縦に積む。
  // nameFitLength は、大きな文字で名前を語の間でだけ分けて縮めるときの、1 行の文字数の上限。これより長い行になる名前は縮めず、標準の禁則で折り返す（縮めて標準の大きさを下回らないように）。
  layout: { stackFontScale: 1.4, nameFitLength: 12 },
} as const;

type Theme = typeof shared & { colors: ThemeColors; tasteColors: readonly (readonly string[])[]; scheme: 'light' | 'dark' };
export type TextTone = 'text' | 'textMuted' | 'accent' | 'onPrimary' | 'danger' | 'warning' | 'disabledText' | 'tickMajor';

export const themes: Record<'light' | 'dark', Theme> = {
  light: { ...shared, colors: lightColors, tasteColors: lightTasteColors, scheme: 'light' },
  dark: { ...shared, colors: darkColors, tasteColors: darkTasteColors, scheme: 'dark' },
};
