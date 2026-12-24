import { ROASTS } from '../domain/choices';
import { themes } from '../theme/tokens';
import { estimateRoast, type Pixels } from './roastColor';

type Rgb = readonly [number, number, number];
const { roastColors } = themes.light;
const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as unknown as Rgb;

/** 明るさ（光の量）を times 倍にした色。 */
const lit = (color: Rgb, times: number) => color.map((value) => Math.min(255, Math.round(255 * ((value / 255) ** 2.2 * times) ** (1 / 2.2)))) as unknown as Rgb;

/** 一辺 SIDE の場面を、一辺 SMALL の写真に撮る。 */
const SIDE = 256;
const SMALL = 128;
function photo(paint: (x: number, y: number) => Rgb): Pixels {
  const data = new Uint8Array(4 * SMALL * SMALL);
  const step = SIDE / SMALL;
  for (let y = 0; y < SMALL; y += 1) for (let x = 0; x < SMALL; x += 1) data.set([...paint(x * step, y * step), 255], 4 * (y * SMALL + x));
  return { width: SMALL, height: SMALL, data };
}

/** 豆を敷き詰めた写真。左上から光が当たり、豆の右下と中央の溝と豆のすき間は暗い。light は位置ごとの光の強さ。 */
function beans(color: Rgb, light: (x: number, y: number) => number = () => 1) {
  const cell = 28;
  return (x: number, y: number): Rgb => {
    // ますに 1 粒ずつ、市松に向きを変えて置く。u は豆の長いほう、v は短いほうの、中心からの位置（端で 1）。
    const [across, down] = [2 * ((x % cell) / cell - 0.5), 2 * ((y % cell) / cell - 0.5)];
    const [u, v] = (Math.floor(x / cell) + Math.floor(y / cell)) % 2 ? [across, down / 0.78] : [down, across / 0.78];
    const edge = u ** 2 + v ** 2;
    if (edge > 1) return lit(color, 0.04 * light(x, y));
    if (Math.abs(v - 0.1 * Math.sin(3 * u)) < 0.08) return lit(color, 0.12 * light(x, y));
    // 横・縦・高さの半径が 0.95・0.68・0.58 の楕円体の、面の向き。
    const normal = [u / 0.95, v / 0.68, Math.sqrt(1 - edge) / 0.58];
    const facing = (0.86 * normal[2] - 0.36 * normal[0] - 0.36 * normal[1]) / Math.hypot(...normal);
    return lit(color, (0.4 + 0.6 * Math.max(0, facing)) * light(x, y));
  };
}

const flat = (color: Rgb) => () => color;
const inside = (x: number, y: number) => Math.hypot(x - SIDE / 2, y - SIDE / 2) < 105;

describe('豆の写真からの焙煎度', () => {
  const roasts = ROASTS.map(({ id }) => [id, rgb(roastColors[id])] as const);

  it.each(roasts)('%s の色の豆を見分ける', (id, color) => {
    expect(estimateRoast(photo(beans(color)))).toBe(id);
  });

  it.each(roasts)('皿や机に載せた %s の豆を、背景に引かれずに見分ける', (id, color) => {
    for (const back of ['#E2E2E2', '#A0784F']) {
      const pile = beans(color);
      expect(estimateRoast(photo((x, y) => (inside(x, y) ? pile(x, y) : rgb(back))))).toBe(id);
    }
  });

  it.each(roasts)('光が片側に寄った %s の豆を見分ける', (id, color) => {
    expect(estimateRoast(photo(beans(color, (x) => 1.2 - (0.4 * x) / SIDE)))).toBe(id);
  });

  it.each([['暗い写真', [0.7, 0.7, 0.7]], ['明るい写真', [1.3, 1.3, 1.3]], ['電球の光', [1, 0.8, 0.55]], ['日陰の光', [0.7, 0.85, 1]]] as const)('%sでも、白い皿が写っていれば明るさと色かぶりを直して見分ける', (_, light) => {
    const cast = (color: Rgb) => color.map((value, channel) => lit([value, value, value], light[channel])[0]) as unknown as Rgb;
    for (const id of ['cinnamon', 'high', 'full_city'] as const) {
      const pile = beans(rgb(roastColors[id]));
      expect(estimateRoast(photo((x, y) => cast(inside(x, y) ? pile(x, y) : rgb('#E2E2E2'))))).toBe(id);
    }
  });

  it('横長の写真でも見分ける', () => {
    const { data } = photo(beans(rgb(roastColors.city)));
    expect(estimateRoast({ width: SMALL, height: 96, data: data.slice(0, 4 * SMALL * 96) })).toBe('city');
  });

  it.each([
    ['白い紙', '#F5F5F0'], ['黒い布', '#101010'], ['灰色の壁', '#808080'], ['木の机', '#A0784F'], ['クラフト紙の袋', '#C8A47A'], ['緑の葉', '#3A7D44'],
    ...ROASTS.map(({ id }) => [`${id} の色の平らな面`, roastColors[id]]),
  ])('豆の写っていない写真（%s）では決めない', (_, color) => {
    expect(estimateRoast(photo(flat(rgb(color))))).toBeNull();
    // 木目や紙のむらくらいの濃淡があっても決めない。
    expect(estimateRoast(photo((x, y) => lit(rgb(color), 1 + 0.12 * Math.sin(y / 5 + x / 40))))).toBeNull();
  });

  it.each([['生豆', '#A8B090'], ['青い豆', '#3B5F9B'], ['白すぎる豆', '#E8D3B8'], ['黒すぎる豆', '#1E1512']])('焙煎した豆の色でない%sでは決めない', (_, color) => {
    expect(estimateRoast(photo(beans(rgb(color))))).toBeNull();
  });

  // 文字や溝は豆のすき間と同じくらい暗いが、地の茶色が平らか、明るさの変わる向きがそろっている。
  it.each<[string, (x: number, y: number) => number]>([
    ['文字の入ったクラフト紙', (x, y) => (y % 24 < 14 && (x * 7 + Math.floor(y / 24) * 13) % 17 < 5 ? 0.05 : 1)],
    ['横じま', (_x, y) => (y % 20 < 8 ? 0.2 : 1)], ['斜めの木目', (x, y) => 0.55 + 0.45 * Math.sin((x + 2 * y) / 7)],
    ['れんが', (x, y) => (y % 32 < 5 || (x + 32 * (Math.floor(y / 32) % 2)) % 64 < 5 ? 0.15 : 1)], ['ざらついた布', (x, y) => ((x * 7919 + y * 104729) % 97) / 97],
  ])('茶色い%sを豆とみなさない', (_, light) => {
    for (const color of ['#C8A47A', '#A0784F', '#7B4F2F']) expect(estimateRoast(photo((x, y) => lit(rgb(color), light(x, y))))).toBeNull();
  });
});
