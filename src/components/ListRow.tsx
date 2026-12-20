import { Pressable, View, useWindowDimensions } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { useTheme } from '../theme';
import { AppText } from './AppText';

export type ListRowProps = {
  title: string;
  description?: string;
  detail?: string;
  onPress?: () => void;
  chevron?: boolean;
  disabled?: boolean;
  selected?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

export function ListRow({ title, description, detail, onPress, chevron = false, disabled = false, selected, accessibilityLabel, accessibilityHint }: ListRowProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  const content = (
    <>
      <View style={{ flex: stacked ? undefined : 1, gap: theme.space.xs }}>
        <AppText variant="label" tone={disabled ? 'disabledText' : 'text'}>{title}</AppText>
        {description && <AppText variant="caption" tone="textMuted">{description}</AppText>}
      </View>
      {detail && <AppText variant="number" tone={selected ? 'accent' : 'textMuted'}>{detail}</AppText>}
      {chevron && !stacked && <SymbolView name="chevron.right" tintColor={theme.colors.textMuted} size={theme.size.chevron} weight="semibold" />}
    </>
  );
  const style = {
    minHeight: theme.size.control,
    paddingVertical: theme.space.md,
    gap: theme.space.md,
    borderBottomWidth: theme.borderWidth.regular,
    borderBottomColor: theme.colors.divider,
    flexDirection: stacked ? 'column' : 'row',
    alignItems: stacked ? 'stretch' : 'center',
  } as const;
  const label = accessibilityLabel ?? [title, description, detail].filter(Boolean).join('。');
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLanguage="ja-JP"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [style, { opacity: pressed ? theme.opacity.pressed : theme.opacity.resting }]}
    >{content}</Pressable>
  ) : <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={label} style={style}>{content}</View>;
}

export type SectionHeadingProps = { title: string; description?: string };

export function SectionHeading({ title, description }: SectionHeadingProps) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space.xs }}>
      <AppText variant="overline" tone="textMuted" accessibilityRole="header">{title}</AppText>
      {description && <AppText variant="caption" tone="textMuted">{description}</AppText>}
    </View>
  );
}
