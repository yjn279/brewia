import { ROASTS } from '../domain/choices';
import { HISTORY_LEVELS } from '../components/taste';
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

// ground の上に、color を不透明度 opacity で重ねた色。
const mixed = (color: string, ground: string, opacity: number) => `#${[1, 3, 5].map((start) => {
  const [over, under] = [color, ground].map((hex) => parseInt(hex.slice(start, start + 2), 16));
  return Math.round(over * opacity + under * (1 - opacity)).toString(16).padStart(2, '0');
}).join('')}`;

describe.each(['light', 'dark'] as const)('%s の読みやすさ', (scheme) => {
  const { colors, opacity } = themes[scheme];

  it('文字と背景のコントラストが 4.5:1 以上ある', () => {
    const pairs = [
      [colors.text, colors.background], [colors.textMuted, colors.background], [colors.text, colors.surface], [colors.textMuted, colors.surface],
      [colors.text, colors.surfacePressed], [colors.textMuted, colors.surfacePressed], [colors.danger, colors.surfacePressed], [colors.accent, colors.surfacePressed],
      [colors.onPrimary, colors.primary], [colors.selectedMuted, colors.primary],
      [colors.accent, colors.background], [colors.accent, colors.surface], [colors.accent, colors.accentSurface], [colors.onAccent, colors.accent], [colors.text, colors.accentFaint], [colors.text, colors.faint],
      [colors.danger, colors.background], [colors.danger, colors.surface], [colors.onDanger, colors.danger], [colors.disabledText, colors.disabledSurface], [colors.onGoogle, colors.google],
    ];
    for (const [foreground, background] of pairs) expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });

  it('上端の行の見出しは、後ろに本文のどの色が来ても 4.5:1 以上で読める', () => {
    for (const behind of [colors.text, colors.primary, colors.accent, colors.surface]) {
      expect(contrast(colors.text, mixed(colors.background, behind, opacity.header))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('吹き出しの文は 7:1 以上で読める', () => {
    expect(contrast(colors.onTip, colors.tip)).toBeGreaterThanOrEqual(7);
  });

  it('うすい豆のアイコンと、味わいの図の矢印と丸、投目のグラフの予定の線と進んだ線を、地の色から識別できる', () => {
    expect(contrast(colors.faintIcon, colors.background)).toBeGreaterThanOrEqual(3);
    for (const color of [colors.tickMajor, colors.accent]) for (const ground of [colors.background, colors.surface]) expect(contrast(color, ground)).toBeGreaterThanOrEqual(3);
  });

  it('味わいの小さな印の丸を、印の地から識別できる', () => {
    expect(contrast(colors.accent, colors.surfacePressed)).toBeGreaterThanOrEqual(3);
  });

  it('選んでいる人の丸を、ほかの人の丸と未記録の丸から識別できる', () => {
    for (const other of [colors.accentFaint, colors.faint]) expect(contrast(colors.accent, other)).toBeGreaterThanOrEqual(3);
  });

  it('押せる面と選んだ面を、色の差で見分けられる', () => {
    expect(contrast(colors.surface, colors.background)).toBeGreaterThanOrEqual(1.1);
    expect(contrast(colors.primary, colors.surface)).toBeGreaterThanOrEqual(3);
  });

  it('投目のボタンの、注ぎ始めと注ぎ終わりを、色の差で見分けられる', () => {
    expect(contrast(colors.primary, colors.accent)).toBeGreaterThanOrEqual(1.8);
  });
});

// CIELAB（白色点 D65）の L*。sRGB の相対輝度 Y（D65 の白で 1）から求める。
function lightness(hex: string): number {
  const ratio = luminance(hex);
  const f = ratio > (6 / 29) ** 3 ? Math.cbrt(ratio) : ratio / (3 * (6 / 29) ** 2) + 4 / 29;
  return 116 * f - 16;
}

describe('焙煎度の色', () => {
  const { roastColors } = themes.light;

  it('すべての焙煎度が色を持ち、明暗の表示で同じ色を使う', () => {
    expect(Object.keys(roastColors).sort()).toEqual(ROASTS.map((roast) => roast.id).sort());
    expect(themes.dark.roastColors).toBe(roastColors);
  });

  // 基準の L* は 62 から 20 まで 6 ずつ等間隔に下がる（docs/app.md の「焙煎度の色」）。
  it.each(ROASTS.map((roast, index) => [roast.id, roast.lightness, 62 - 6 * index] as const))('%s の L* が基準と ±0.5 以内で一致する', (id, base, expected) => {
    expect(base).toBe(expected);
    expect(Math.abs(lightness(roastColors[id]) - base)).toBeLessThanOrEqual(0.5);
  });
});

describe('これまでの味わいの濃さ', () => {
  it.each([['light', -1], ['dark', 1]] as const)('%s の表示で、隣り合う段の明るさ（L*）が、同じ向きに 9 以上離れている', (scheme, direction) => {
    const { surfacePressed, accentFaint, accent } = themes[scheme].colors;
    const levels = [surfacePressed, ...Array.from({ length: HISTORY_LEVELS }, (_, index) => mixed(accent, accentFaint, index / (HISTORY_LEVELS - 1)))].map(lightness);
    for (const [index, level] of levels.slice(1).entries()) expect(direction * (level - levels[index])).toBeGreaterThanOrEqual(9);
  });
});
