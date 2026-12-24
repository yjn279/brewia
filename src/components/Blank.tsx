import { View } from 'react-native';
import { useTheme, type IconName } from '../theme';
import { AppText } from './AppText';
import { Icon, Spinner } from './Icon';

// 中身がないときに、本文の真ん中に 1 つだけ置くもの。message は読めなかったことの 1 文、icon は空の一覧の印で、どちらもなければ読み込み中の回る印。
// 本文の下の余白の分を戻し、上端の行と下の帯の真ん中に置く。
export function Blank({ icon, message }: { icon?: IconName; message?: string }) {
  return (
    <View style={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', marginBottom: -useTheme().space.lg }}>
      {message !== undefined ? <AppText tone="textMuted" accessibilityRole="alert" style={{ textAlign: 'center' }}>{message}</AppText>
        : icon ? <Icon name={icon} size="large" /> : <Spinner tone="textMuted" />}
    </View>
  );
}
