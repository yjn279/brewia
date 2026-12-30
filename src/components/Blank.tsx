import { View } from 'react-native';
import { useTheme, type IconName } from '../theme';
import { AppText } from './AppText';
import { Icon, Spinner } from './Icon';

// 中身がないときに、本文の真ん中に 1 つだけ置くもの。message は読めなかったことの 1 文、icon は空の一覧の印で、どちらもなければ読み込み中の回る印。
// 本文の下の余白（space.lg）を、上端の行の下か、上端の行のない本文の上の余白（space.sm）とそろえ、上端と下の帯の真ん中に置く。
export function Blank({ icon, message }: { icon?: IconName; message?: string }) {
  const { space } = useTheme();
  return (
    <View style={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', marginBottom: space.sm - space.lg }}>
      {message !== undefined ? <AppText tone="textMuted" accessibilityRole="alert" style={{ textAlign: 'center' }}>{message}</AppText>
        : icon ? <Icon name={icon} size="large" /> : <Spinner tone="textMuted" />}
    </View>
  );
}
