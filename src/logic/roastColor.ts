import { ROASTS, type RoastId } from '../domain/choices';

// 豆の写真の色から、焙煎度を見積もる。

/** 小さく縮めた写真。data は左上から右へ並ぶ、1 画素 4 バイト（赤・緑・青・使わない値）の sRGB。 */
export type Pixels = { width: number; height: number; data: Uint8Array };

/** 背景とみなす縁の幅（一辺に対する割合）。 */
const EDGE = 0.2;
/**
 * 豆が写っているとみなす条件。丸い豆が並ぶと、次の 4 つがそろう。
 * BROWN: 焙煎した豆の茶色が占める割合の下限。
 * ROUND: 茶色の明るさの中央の値が、豆の表面の何倍までか。丸い面は、なだらかに暗くなる。紙や板のように平らな面は、どこも同じ明るさになる。
 * GAPS: 豆の表面の 0.7 倍より暗い、豆どうしのすき間が占める割合の下限。
 * STRIPES: 明るさの変わる向きのそろい方（0〜1）の上限。木目やしま模様は 1 に近い。
 */
const BROWN = 0.25;
const ROUND = 0.92;
const GAPS = 0.15;
const STRIPES = 0.7;
/** 豆の表面の明るさを測る所。茶色を暗い順に並べたときの割合で、陰になった側と、照り返しを避ける。 */
const SURFACE = 0.85;
/** 基準の L* から離れてよい幅。基準どうしの間隔（6）の半分。 */
const REACH = 3;
/** 白い紙や皿とみなす、明るさ（L*）の下限と、写真に占める割合の下限。light は、ほどよい明るさで撮れた写真の、白い紙の光の量（L* で 90）。 */
const WHITE = { lightness: 75, share: 0.1, light: 0.76 };

const linear = Float64Array.from({ length: 256 }, (_, value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
const curve = (ratio: number) => (ratio > (6 / 29) ** 3 ? Math.cbrt(ratio) : ratio / (3 * (6 / 29) ** 2) + 4 / 29);

type Rgb = [red: number, green: number, blue: number];
/** 光の量（0〜1）の CIELAB（白色点 D65）の、明るさ L* と、鮮やかさと、色相（度）。 */
function look([r, g, b]: Rgb): { lightness: number; chroma: number; hue: number } {
  const x = curve((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
  const y = curve(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
  const z = curve((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
  const [a, bStar] = [500 * (x - y), 200 * (y - z)];
  return { lightness: 116 * y - 16, chroma: Math.hypot(a, bStar), hue: Math.atan2(bStar, a) * (180 / Math.PI) };
}

/** 小さいほうから share の割合の所の値。 */
const quantile = (values: readonly number[], share: number) => [...values].sort((first, second) => first - second)[Math.floor((values.length - 1) * share)];

/** 白い紙や皿が写っていれば、それが白く見えるように、赤・緑・青の光の量に掛ける倍率。写真の明るさと、電球などの色かぶりを直す。なければ 1。 */
function whiteBalance(colors: readonly Rgb[]): Rgb {
  const white = colors.filter((color) => { const { lightness, chroma } = look(color); return lightness > WHITE.lightness && chroma < 35; });
  if (white.length < WHITE.share * colors.length) return [1, 1, 1];
  return [0, 1, 2].map((channel) => WHITE.light / quantile(white.map((color) => color[channel]), 0.5)) as Rgb;
}

/** 写真に写った豆の焙煎度。豆が写っていないか、豆の色が焙煎度の範囲を外れていれば null。 */
export function estimateRoast({ width, height, data }: Pixels): RoastId | null {
  const colors = Array.from({ length: width * height }, (_, index): Rgb => [linear[data[4 * index]], linear[data[4 * index + 1]], linear[data[4 * index + 2]]]);
  const balance = whiteBalance(colors);
  const [left, right, top, bottom] = [EDGE * width, (1 - EDGE) * width, EDGE * height, (1 - EDGE) * height].map(Math.round);
  const rows = Array.from({ length: bottom - top }, (_, y) => Array.from({ length: right - left }, (__, x) =>
    look(colors[(top + y) * width + left + x].map((value, channel) => value * balance[channel]) as Rgb)));

  const all = rows.flat();
  const brown = all.filter(({ lightness, chroma, hue }) => chroma > 0.15 * lightness && chroma < 50 && hue > 25 && hue < 90).map(({ lightness }) => lightness);
  if (brown.length === 0 || brown.length < BROWN * all.length) return null;
  const surface = quantile(brown, SURFACE);
  if (quantile(brown, 0.5) > ROUND * surface) return null;
  if (all.filter(({ lightness }) => lightness < 0.7 * surface).length < GAPS * all.length) return null;

  // 隣の画素との明るさの差から、変わる向きのそろい方を求める（構造テンソル）。
  let [xx, yy, xy] = [0, 0, 0];
  for (let y = 0; y + 1 < rows.length; y += 1) {
    for (let x = 0; x + 1 < rows[y].length; x += 1) {
      const [dx, dy] = [rows[y][x + 1].lightness - rows[y][x].lightness, rows[y + 1][x].lightness - rows[y][x].lightness];
      xx += dx * dx; yy += dy * dy; xy += dx * dy;
    }
  }
  if (Math.hypot(xx - yy, 2 * xy) > STRIPES * (xx + yy)) return null;

  const nearest = ROASTS.reduce((best, roast) => (Math.abs(roast.lightness - surface) < Math.abs(best.lightness - surface) ? roast : best));
  return Math.abs(nearest.lightness - surface) <= REACH ? nearest.id : null;
}
