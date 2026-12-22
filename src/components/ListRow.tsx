import type { ReactNode } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Icon } from './Icon';

type ListRowProps = {
  title: string;
  description?: string;
  detail?: string;
  // leading は名前の前の目印（国旗、焙煎度の色）、trailing は右の目印（焙煎度の色）。どちらも読み上げからは隠したもの。
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  disabled?: boolean;
  // checked は選ぶ一覧で選択中の行。チェックの印で示す。
  checked?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

// 一覧の行。線で区切らず、行の高さと余白でまとまりを作る。
export function ListRow({ title, description, detail, leading, trailing, onPress, chevron = false, disabled = false, checked, accessibilityLabel, accessibilityHint }: ListRowProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  // 大きな文字では、名前の前の目印を名前の上に置き、名前に行の幅を譲る。
  const large = fontScale >= theme.layout.stackFontScale;
  // 選ぶ一覧の行は積まず、チェックの印を右に置いたまま名前を折り返す。
  const stacked = large && checked === undefined;
  const content = (
    <>
      <View style={{ flex: stacked ? undefined : 1, gap: theme.space.xs }}>
        <View style={{ flexDirection: large ? 'column' : 'row', alignItems: large ? 'flex-start' : 'center', gap: theme.space.sm }}>
          {leading}
          <AppText variant={chevron ? 'label' : 'body'} tone={disabled ? 'disabledText' : 'text'}>{title}</AppText>
        </View>
        {description && <AppText variant="caption" tone="textMuted">{description}</AppText>}
      </View>
      {detail && <AppText variant="number" tone="textMuted">{detail}</AppText>}
      {trailing}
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
