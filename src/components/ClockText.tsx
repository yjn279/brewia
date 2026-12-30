import { useWindowDimensions } from 'react-native';
import { useTheme, type TextTone } from '../theme';
import { AppText } from './AppText';

// 時計の書体の、数字とコロンの幅（文字の大きさに対する比）。
const DIGIT = 0.58;
const COLON = 0.19;

// 時計と総抽出時間の数字。画面の幅から左右の空き（size.clockInset）を除いた幅に入らなければ、入るまで小さくする。
// iOS の文字を縮める仕組みでは、縮めた分だけ数字が下へずれるので、行の高さも一緒に小さくし、上下の中央を保つ。
export function ClockText({ tone, children }: { tone?: TextTone; children: string }) {
  const { size, space, typography: { clock } } = useTheme();
  const { width } = useWindowDimensions();
  const needed = clock.fontSize * [...children].reduce((sum, letter) => sum + (letter === ':' ? COLON : DIGIT), 0);
  const scale = Math.min(1, (width - 2 * (space.edge + size.clockInset)) / needed);
  return (
    <AppText variant="clock" tone={tone} numberOfLines={1} adjustsFontSizeToFit style={{
      fontSize: clock.fontSize * scale, lineHeight: clock.lineHeight * scale, marginVertical: clock.marginVertical * scale, letterSpacing: clock.letterSpacing * scale,
    }}>{children}</AppText>
  );
}
