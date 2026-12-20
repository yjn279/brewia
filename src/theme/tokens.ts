import type { TextStyle } from 'react-native';

const lightColors = {
  background: '#F5F7F7',
  surface: '#FFFFFF',
  surfaceMuted: '#E9EEEE',
  text: '#19282B',
  textMuted: '#526467',
  border: '#718385',
  divider: '#D5DEDF',
  accent: '#146A70',
  onAccent: '#FFFFFF',
  accentSurface: '#E0EFF0',
  danger: '#AC303C',
  onDanger: '#FFFFFF',
  warning: '#785600',
  warningSurface: '#F7EED3',
  disabledSurface: '#E4E9E9',
  disabledText: '#5C6B6E',
} as const;

export type ThemeColors = { [Key in keyof typeof lightColors]: string };

const darkColors: ThemeColors = {
  background: '#10191B',
  surface: '#1B282B',
  surfaceMuted: '#29393C',
  text: '#EDF3F3',
  textMuted: '#B0C2C5',
  border: '#7F969A',
  divider: '#394D51',
  accent: '#83CCD0',
  onAccent: '#102D30',
  accentSurface: '#213D41',
  danger: '#FFABB3',
  onDanger: '#4B111A',
  warning: '#E5C779',
  warningSurface: '#3B3421',
  disabledSurface: '#2D3B3E',
  disabledText: '#A5B7BA',
};

const space = { none: 0, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
const radius = { sm: 8, md: 16, lg: 24, full: 999 } as const;

// iOS の標準書体を使い、数字だけを等幅にする。
const typography = {
  title: { fontSize: 32, lineHeight: 40, fontWeight: '700' },
  heading: { fontSize: 22, lineHeight: 30, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 26, fontWeight: '400' },
  label: { fontSize: 17, lineHeight: 26, fontWeight: '600' },
  caption: { fontSize: 14, lineHeight: 22, fontWeight: '400' },
  number: { fontSize: 28, lineHeight: 36, fontWeight: '500', fontVariant: ['tabular-nums'] },
  timer: { fontSize: 72, lineHeight: 88, fontWeight: '300', fontVariant: ['tabular-nums'] },
} satisfies Record<string, TextStyle>;

const shared = {
  space,
  radius,
  typography,
  size: { touch: 44, control: 52, largeControl: 72, multiline: 120, tasteCell: 44, marker: 12, icon: 24 },
  borderWidth: { regular: 1, selected: 2 },
  opacity: { pressed: 0.7, resting: 1 },
  layout: { stackFontScale: 1.4 },
} as const;

export type Theme = typeof shared & { colors: ThemeColors; scheme: 'light' | 'dark' };
export type TypographyName = keyof typeof typography;
export type TextTone = 'text' | 'textMuted' | 'accent' | 'onAccent' | 'danger' | 'onDanger' | 'warning' | 'disabledText';

export const themes: Record<'light' | 'dark', Theme> = {
  light: { ...shared, colors: lightColors, scheme: 'light' },
  dark: { ...shared, colors: darkColors, scheme: 'dark' },
};
