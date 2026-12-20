import { Pressable, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { useTheme } from '../theme';
import { AppText } from './AppText';

type ScreenHeaderProps = {
  title: string;
  back?: { label: string; onPress: () => void; disabled?: boolean };
};

// 本文とともにスクロールする。見出しの拡大には上限があり、内容に場所を譲る。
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
          <AppText variant="label" tone={back.disabled ? 'disabledText' : 'accent'}>{back.label}</AppText>
        </Pressable>
      )}
      <AppText variant="title" accessibilityRole="header">{title}</AppText>
    </View>
  );
}
