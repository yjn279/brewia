import { View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Button } from './Button';

type ScreenHeaderProps = {
  title: string;
  back?: { label: string; onPress: () => void; disabled?: boolean };
};

// 本文とともにスクロールするため、大きな文字でも見出し全体を読める。
export function ScreenHeader({ title, back }: ScreenHeaderProps) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space.lg }}>
      {back && <Button {...back} variant="quiet" style={{ alignSelf: 'flex-start', paddingHorizontal: theme.space.none }} />}
      <AppText variant="title" accessibilityRole="header">{title}</AppText>
    </View>
  );
}
