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
      [colors.text, colors.surfaceMuted], [colors.textMuted, colors.surfaceMuted],
      [colors.accent, colors.background], [colors.accent, colors.surface], [colors.accent, colors.accentSurface],
      [colors.text, colors.accentSurface], [colors.onPrimary, colors.primary],
      [colors.danger, colors.background], [colors.onDanger, colors.danger],
      [colors.warning, colors.warningSurface], [colors.disabledText, colors.disabledSurface],
    ];
    for (const [foreground, background] of pairs) expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });

  it('入力欄とパッドの輪郭、主ボタンの面を背景から識別できる', () => {
    expect(contrast(colors.border, colors.surface)).toBeGreaterThanOrEqual(3);
    expect(contrast(colors.border, colors.background)).toBeGreaterThanOrEqual(3);
    expect(contrast(colors.primary, colors.background)).toBeGreaterThanOrEqual(3);
  });
});
