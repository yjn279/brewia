import { ROASTS } from '../domain/choices';
import { themes } from './tokens';

function luminance(hex: string): number {
  const channels = hex.slice(1).match(/.{2}/g);
  if (!channels || channels.length !== 3) throw new Error('RGB の色を指定してください。');
  const [red, green, blue] = channels.map((channel) => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

function contrast(first: string, second: string): number {
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

describe.each(['light', 'dark'] as const)('%s の読みやすさ', (scheme) => {
  const { colors } = themes[scheme];

  it('文字と背景のコントラストが 4.5:1 以上ある', () => {
    const pairs = [
      [colors.text, colors.background], [colors.textMuted, colors.background],
      [colors.text, colors.surface], [colors.textMuted, colors.surface],
      [colors.accent, colors.background], [colors.accent, colors.surface], [colors.onPrimary, colors.primary],
      [colors.danger, colors.background], [colors.warning, colors.background], [colors.warning, colors.surface],
      [colors.disabledText, colors.disabledSurface],
    ];
    for (const [foreground, background] of pairs) expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });

  it('入力欄とパッドの輪郭、主ボタンの面を背景から識別できる', () => {
    expect(contrast(colors.border, colors.surface)).toBeGreaterThanOrEqual(3);
    expect(contrast(colors.border, colors.background)).toBeGreaterThanOrEqual(3);
    expect(contrast(colors.primary, colors.background)).toBeGreaterThanOrEqual(3);
  });

  it('面と、地の色の入力欄と、無効の欄を、色の差で見分けられる', () => {
    expect(contrast(colors.surface, colors.background)).toBeGreaterThanOrEqual(1.15);
    expect(contrast(colors.disabledSurface, colors.background)).toBeGreaterThanOrEqual(1.15);
  });
});

it('暗い表示では、押せないボタンの文字と無効の面のコントラストが 7:1 以上ある', () => {
  const { colors } = themes.dark;
  expect(contrast(colors.disabledText, colors.disabledSurface)).toBeGreaterThanOrEqual(7);
});

// CIELAB（白色点 D65）の L*。sRGB の相対輝度 Y（D65 の白で 1）から求める。
function lightness(hex: string): number {
  const ratio = luminance(hex);
  const f = ratio > (6 / 29) ** 3 ? Math.cbrt(ratio) : ratio / (3 * (6 / 29) ** 2) + 4 / 29;
  return 116 * f - 16;
}

describe.each([['light', 54, 18], ['dark', 58, 17]] as const)('%s の味わいの色', (scheme, center, step) => {
  const { tasteColors } = themes[scheme];
  const cells = [0, 1, 2].flatMap((row) => [0, 1, 2].map((column) => [row, column] as const));

  // 真ん中を center とし、薄いほうへ 1 段で step 明るく、苦味のほうへ 1 段で 7 暗くなる（docs/app.md の「味わいの色」）。
  it.each(cells)('行 %s、列 %s の L* が基準と ±0.5 以内で一致する', (row, column) => {
    expect(Math.abs(lightness(tasteColors[row][column]) - (center + step * (row - 1) - 7 * (column - 1)))).toBeLessThanOrEqual(0.5);
  });
});

// 焙煎度ごとの基準の L*。62 から 20 まで 6 ずつ等間隔に下げる（docs/app.md の「焙煎度の色」）。
const roastLightness = { light: 62, cinnamon: 56, medium: 50, high: 44, city: 38, full_city: 32, french: 26, italian: 20 };

describe('焙煎度の色', () => {
  const { roastColors } = themes.light;

  it('すべての焙煎度が色を持ち、明暗の表示で同じ色を使う', () => {
    expect(Object.keys(roastColors).sort()).toEqual(ROASTS.map((roast) => roast.id).sort());
    expect(themes.dark.roastColors).toBe(roastColors);
  });

  it.each(ROASTS.map((roast) => roast.id))('%s の L* が基準と ±0.5 以内で一致する', (id) => {
    expect(Math.abs(lightness(roastColors[id]) - roastLightness[id])).toBeLessThanOrEqual(0.5);
  });

  it('ライトからイタリアンへ単調に暗くなる', () => {
    const values = ROASTS.map((roast) => lightness(roastColors[roast.id]));
    for (let index = 1; index < values.length; index += 1) expect(values[index]).toBeLessThan(values[index - 1]);
  });
});
