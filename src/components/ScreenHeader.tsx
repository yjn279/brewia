import { Pressable, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { useTheme } from '../theme';
import { AppText } from './AppText';

type ScreenHeaderProps = {
  title: string;
  // text は画面に出す戻り先の名前、label は読み上げの文。
  back?: { text: string; label: string; onPress: () => void; disabled?: boolean };
};

// 本文とともにスクロールする。戻る操作は iOS の標準と同じく、山括弧と戻り先の名前で控えめに示す。
export function ScreenHeader({ title, back }: ScreenHeaderProps) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space.sm }}>
      {back && (
        <Pressable
          accessibilityRole="button"
          accessibilityLanguage="ja-JP"
          accessibilityLabel={back.label}
          accessibilityState={{ disabled: back.disabled ?? false }}
          disabled={back.disabled}
          onPress={back.onPress}
          hitSlop={theme.space.sm}
          style={({ pressed }) => ({
            alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: theme.space.xs,
            minHeight: theme.size.touch, opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
          })}
        >
          <SymbolView name="chevron.left" tintColor={back.disabled ? theme.colors.disabledText : theme.colors.accent} size={theme.size.chevron} weight="semibold" />
          <AppText tone={back.disabled ? 'disabledText' : 'accent'}>{back.text}</AppText>
        </Pressable>
      )}
      <AppText variant="title" accessibilityRole="header">{title}</AppText>
    </View>
  );
}
