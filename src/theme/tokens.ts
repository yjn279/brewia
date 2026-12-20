import type { TextStyle } from 'react-native';

// 明るい表示: 紙のフィルターやミルクのような温かい白を地に、焦げ茶の文字、銅色の強調。
const lightColors = {
  background: '#F5EFE6',
  surface: '#FCF8F2',
  surfaceMuted: '#EBE2D5',
  text: '#2B1E16',
  textMuted: '#6A574A',
  border: '#8C7767',
  divider: '#E0D4C4',
  accent: '#94501F',
  accentSurface: '#F2E2D0',
  primary: '#94501F',
  onPrimary: '#FFF8F0',
  danger: '#A3352B',
  onDanger: '#FFF8F0',
  warning: '#7A5000',
  warningSurface: '#F5E6C4',
  disabledSurface: '#E6DDD1',
  disabledText: '#66584E',
} as const;

export type ThemeColors = { [Key in keyof typeof lightColors]: string };

// 暗い表示: エスプレッソの焦げ茶を地に、クレマの色の文字と強調。主ボタンは沈んだ銅色の面にする。
const darkColors: ThemeColors = {
  background: '#16100C',
  surface: '#211913',
  surfaceMuted: '#2D231C',
  text: '#F2E9DF',
  textMuted: '#BCAA99',
  border: '#86715F',
  divider: '#392D24',
  accent: '#D9A577',
  accentSurface: '#3A2819',
  primary: '#8E5530',
  onPrimary: '#FBEFE2',
  danger: '#F0A08F',
  onDanger: '#2A0F0A',
  warning: '#E3BE74',
  warningSurface: '#382B17',
  disabledSurface: '#2A211B',
  disabledText: '#A39383',
};

const space = { none: 0, xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
const radius = { md: 14, lg: 22, full: 999 } as const;

// iOS の標準書体を使い、数字は等幅にする。
const typography = {
  clock: { fontSize: 96, lineHeight: 104, fontWeight: '600', fontVariant: ['tabular-nums'], letterSpacing: -2 },
  clockCompact: { fontSize: 72, lineHeight: 80, fontWeight: '600', fontVariant: ['tabular-nums'], letterSpacing: -1.5 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  heading: { fontSize: 20, lineHeight: 28, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 26, fontWeight: '400' },
  label: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
  caption: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  overline: { fontSize: 13, lineHeight: 18, fontWeight: '600', letterSpacing: 0.5 },
  number: { fontSize: 17, lineHeight: 24, fontWeight: '600', fontVariant: ['tabular-nums'] },
  button: { fontSize: 20, lineHeight: 26, fontWeight: '600' },
  tab: { fontSize: 11, lineHeight: 14, fontWeight: '500' },
} satisfies Record<string, TextStyle>;

export type TypographyName = keyof typeof typography;

// 文字の拡大の上限（端末の設定に対する倍率）。0 は上限なし。
// 本文は端末の設定に従い、時計・数値・タブ・見出し・ボタンは画面を占めすぎない範囲で止める。
const maxFontScale: Record<TypographyName, number> = {
  clock: 1.2,
  clockCompact: 1.2,
  title: 1.5,
  heading: 0,
  body: 0,
  label: 0,
  caption: 0,
  overline: 0,
  number: 2,
  button: 1.6,
  tab: 1.4,
};

const shared = {
  space,
  radius,
  typography,
  maxFontScale,
  size: { touch: 44, control: 52, largeControl: 64, multiline: 120, tasteCell: 44, marker: 10, icon: 22, chevron: 14 },
  borderWidth: { none: 0, regular: 1 },
  opacity: { pressed: 0.7, resting: 1 },
  // compactHeight 未満の画面の高さでは、時計を小さくする。buttonStackFontScale 以上の文字の倍率では、横に並べたボタンを縦に積む。
  layout: { stackFontScale: 1.4, buttonStackFontScale: 1.2, compactHeight: 700, halfBasis: '40%' },
} as const;

export type Theme = typeof shared & { colors: ThemeColors; scheme: 'light' | 'dark' };
export type TextTone = 'text' | 'textMuted' | 'accent' | 'onPrimary' | 'danger' | 'onDanger' | 'warning' | 'disabledText';

export const themes: Record<'light' | 'dark', Theme> = {
  light: { ...shared, colors: lightColors, scheme: 'light' },
  dark: { ...shared, colors: darkColors, scheme: 'dark' },
};
