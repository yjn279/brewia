import type { TextStyle } from 'react-native';
import type { RoastId } from '../domain/choices';

// 明るい表示は温かい白の地にエスプレッソの焦げ茶、暗い表示は茶黒の地にクリーム色。
// 面（surface）は押せるものだけが持つ。濃い色（primary）は選択と主ボタン、銅色（accent）は味わい・提案・いま注いでいる最中だけに使う。
const lightColors = {
  background: '#FFFCF8',
  surface: '#F4EDE3',
  text: '#2B1A11',
  // textMuted は名前と単位。
  textMuted: '#746357',
  primary: '#2B1A11',
  onPrimary: '#FFF8F0',
  // selectedMuted は、選んだ面（primary）の上の名前・単位・取り消しの印。
  selectedMuted: '#CDBCAE',
  accent: '#AD4C18',
  onAccent: '#FFF8F0',
  // accentSurface は提案を反映するボタンの面、accentFaint はその中の味わいの図の、選ばれていない点。
  accentSurface: '#FAE8DB',
  accentFaint: '#E5BFA4',
  disabledSurface: '#EFE6DB',
  disabledText: '#746357',
  // tab は選んでいないタブ。
  tab: '#968577',
  // tick はダイヤルの目盛り、tickMajor は数字を添える太い目盛りと、味わいの図の点。
  tick: '#CCBDAE',
  tickMajor: '#8D7B6D',
  // faint は一覧の小さな図の選ばれていない点と、味わいの図の線。
  faint: '#DCCFC1',
  danger: '#A3352B',
} as const;

type ThemeColors = { [Key in keyof typeof lightColors]: string };

const darkColors: ThemeColors = {
  background: '#15100C',
  surface: '#2A2019',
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
  danger: '#F0A08F',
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

// hair は組の中の面のすき間、sm は近い組の間、lg は面の内側と組の間、edge は画面の左右、xl は離れた組の間。
const space = { none: 0, hair: 2, xs: 4, sm: 8, md: 12, lg: 16, edge: 20, xl: 24, xxl: 32 } as const;
// inner は組の割れ目の角、outer は組の外側の角、pad は味わいの図、full はボタンと印。
const radius = { none: 0, inner: 4, outer: 20, pad: 28, full: 999 } as const;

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
  waiting: 'hourglass',
  expired: 'clock.badge.xmark',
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
  radius,
  roastColors,
  typography,
  maxFontScale,
  // button は主ボタン、touch は押せる大きさの下限で、投目の行・人の名前・見出しの行・下のタブの帯の高さも同じ。
  // condition・field・bean・memo・clock は、条件・文字の欄・豆・メモ・時計の面の高さ。apply は提案を反映するボタン。大きな文字では中身に合わせて伸びる。clockTop は画面の上端から時計の面までの余白。
  // pourNumber は投目の番号の列の幅、pourInset は投目の数字の面の内側の左の余白、finish は「終了」の幅、leading は一覧の行の左の目印の列の幅、glyphColumn は記録の一覧の味わいの図の列の幅、fact は記録の一覧の数字の列の幅。
  // iconMark は文字に添える印、iconSmall は面と行の中の印、icon は操作のアイコン、iconTab は下のタブ、iconLarge は空の画面の印。liveDot は注いでいる投目の点。
  // tastePad は味わいの図の一辺の上限、tasteCell は 1 マスの押せる大きさの下限。
  // tasteDot・tasteRing は図の点・中央の輪。glyph は一覧の小さな図の点。roastSwatch は選択欄の、roastSwatchLarge は一覧の、焙煎度の色の見本の丸の直径。
  // 味わいの塊: tasteMark は頭と、伸びていない塊の直径。中心から tasteReach（pt）まで伸びると、付け根の直径が tasteRoot、中ほどの太さが tasteNeck まで細る。
  // tasteBeads は、付け根から頭までを形づくる丸の間の数（丸は 1 つ多い）。
  // tasteHold は味わいの図を包むスクロールの、図の四辺の外の遊び（pt）。図に触れた指がこのスクロールに取られ、戻るスワイプと本文のスクロールが始まらない。
  size: {
    touch: 44, button: 56, condition: 80, field: 64, bean: 56, memo: 112, clock: 140, clockTop: 30, apply: 52, row: 66,
    pourNumber: 42, pourInset: 14, finish: 116, leading: 40, glyphColumn: 44, fact: 56,
    iconMark: 14, iconSmall: 18, icon: 22, iconTab: 26, iconLarge: 56, liveDot: 10,
    tastePad: 280, tasteCell: 64, tasteDot: 6, tasteRing: 14, tasteMark: 26, tasteRoot: 20, tasteNeck: 12, tasteReach: 124, tasteBeads: 32, tasteHold: 1, glyphDot: 6, roastSwatch: 14, roastSwatchLarge: 24,
  },
  borderWidth: { regular: 1 },
  // faded は期限の切れたものの薄さ。
  opacity: { pressed: 0.6, resting: 1, hidden: 0, faded: 0.5 },
  // 味わいの塊の動き。ばねは Animated.spring の stiffness・damping・mass。
  // tasteFollow は、引きずっている間に頭が指の真下へ追いつくばね（減衰比 約 0.8、約 0.1 秒）。
  // tasteSnap は、押した位置へ頭が伸びるとき、離した位置の中心へ頭が吸い付くとき、中央へ縮むときのばね（減衰比 約 0.55）。1 回だけ行き過ぎて戻り、0.5 秒ほどで止まる。
  // tasteDragStart は、押した位置から指がこの距離（pt）以上動けば、タップではなく引きずりとみなす距離。
  // fade は、計測に入るときなどに、面や文字がその場で薄れて消えたり現れたりする長さ（ミリ秒）。
  // tasteTurnLimit は、伸びた塊の向きをこの角（度）より大きく変えるとき、回さずにいったん中央へ縮んでから伸び直す角。
  motion: {
    tasteFollow: { stiffness: 2000, damping: 70, mass: 1 },
    tasteSnap: { stiffness: 300, damping: 19, mass: 1 },
    tasteDragStart: 6,
    tasteTurnLimit: 90,
    fade: 200,
  },
  // stackFontScale 以上の文字の倍率では行の中身を縦に積む。
  // nameFitLength は、大きな文字で名前を語の間でだけ分けて縮めるときの、1 行の文字数の上限。これより長い行になる名前は縮めず、標準の禁則で折り返す（縮めて標準の大きさを下回らないように）。
  layout: { stackFontScale: 1.4, nameFitLength: 12 },
} as const;

type Theme = typeof shared & { colors: ThemeColors; scheme: 'light' | 'dark' };
export type TextTone = 'text' | 'textMuted' | 'accent' | 'onAccent' | 'onPrimary' | 'selectedMuted' | 'danger' | 'disabledText' | 'tab';

export const themes: Record<'light' | 'dark', Theme> = {
  light: { ...shared, colors: lightColors, scheme: 'light' },
  dark: { ...shared, colors: darkColors, scheme: 'dark' },
};
