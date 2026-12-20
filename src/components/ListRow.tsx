import { Pressable, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Icon } from './Icon';

type ListRowProps = {
  title: string;
  description?: string;
  detail?: string;
  onPress?: () => void;
  chevron?: boolean;
  disabled?: boolean;
  // checked は選ぶ一覧で選択中の行。チェックの印で示す。
  checked?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

// 一覧の行。線で区切らず、行の高さと余白でまとまりを作る。
export function ListRow({ title, description, detail, onPress, chevron = false, disabled = false, checked, accessibilityLabel, accessibilityHint }: ListRowProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  const content = (
    <>
      <View style={{ flex: stacked ? undefined : 1, gap: theme.space.xs }}>
        <AppText variant={chevron ? 'label' : 'body'} tone={disabled ? 'disabledText' : 'text'}>{title}</AppText>
        {description && <AppText variant="caption" tone="textMuted">{description}</AppText>}
      </View>
      {detail && <AppText variant="number" tone="textMuted">{detail}</AppText>}
      {checked !== undefined && <View style={{ minWidth: theme.size.icon }}>{checked && <Icon name="selected" tone="accent" />}</View>}
      {chevron && !stacked && <Icon name="forward" tone="disabledText" size="small" />}
    </>
  );
  const style = {
    minHeight: theme.size.control,
    paddingVertical: theme.space.sm,
    gap: theme.space.lg,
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
      accessibilityState={{ disabled, selected: checked }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [style, { opacity: pressed ? theme.opacity.pressed : theme.opacity.resting }]}
    >{content}</Pressable>
  ) : <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={label} style={style}>{content}</View>;
}

type SectionHeadingProps = { title: string; description?: string };

export function SectionHeading({ title, description }: SectionHeadingProps) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space.xs }}>
      <AppText variant="overline" tone="textMuted" accessibilityRole="header">{title}</AppText>
      {description && <AppText variant="caption" tone="textMuted">{description}</AppText>}
    </View>
  );
}
