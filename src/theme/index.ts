import { useColorScheme } from 'react-native';
import { themes } from './tokens';

export type { Theme, ThemeColors, TypographyName, TextTone } from './tokens';

// 端末が外観を指定していない場合は、標準の明るい表示を使う。
export function useTheme() {
  return themes[useColorScheme() === 'dark' ? 'dark' : 'light'];
}
