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

  it('文字でない丸、線、選んだ面を、地の色から 3:1 以上で識別できる', () => {
    const pairs = [
      [colors.tickMajor, colors.background], [colors.tickMajor, colors.surface], [colors.accent, colors.background], [colors.accent, colors.surface],
      [colors.accent, colors.surfacePressed], [colors.accent, colors.accentFaint], [colors.accent, colors.faint], [colors.primary, colors.ringTrack], [colors.primary, colors.surface],
    ];
    for (const [mark, ground] of pairs) expect(contrast(mark, ground)).toBeGreaterThanOrEqual(3);
  });
});

// CIELAB（白色点 D65）の L*。
function lightness(hex: string): number {
  const ratio = luminance(hex);
  return 116 * (ratio > (6 / 29) ** 3 ? Math.cbrt(ratio) : ratio / (3 * (6 / 29) ** 2) + 4 / 29) - 16;
}

it.each([['light', -1], ['dark', 1]] as const)('%s の表示で、これまでの味わいの隣り合う段の明るさが、同じ向きに 9 以上離れている', (scheme, direction) => {
  const { surfacePressed, accentFaint, accent } = themes[scheme].colors;
  const levels = [surfacePressed, ...Array.from({ length: HISTORY_LEVELS }, (_, index) => mixed(accent, accentFaint, index / (HISTORY_LEVELS - 1)))].map(lightness);
  for (const [index, level] of levels.slice(1).entries()) expect(direction * (level - levels[index])).toBeGreaterThanOrEqual(9);
});
