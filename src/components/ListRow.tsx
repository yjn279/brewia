import type { ReactNode } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme';
import { AppText, useTextScale } from './AppText';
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
// 名前の前の目印は名前の 1 行目の高さの中央に置き、名前は目印の右で折り返す。大きな文字では右に進む印を出さず、名前に幅を譲る。
export function ListRow({ title, description, detail, leading, trailing, onPress, chevron = false, disabled = false, checked, accessibilityLabel, accessibilityHint }: ListRowProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const large = fontScale >= theme.layout.stackFontScale;
  const variant = chevron ? 'label' : 'body';
  const scale = useTextScale(variant);
  const content = (
    <>
      <View style={{ flex: 1, gap: theme.space.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space.sm }}>
          {leading && <View style={{ minHeight: theme.typography[variant].lineHeight * scale, justifyContent: 'center' }}>{leading}</View>}
          <AppText variant={variant} tone={disabled ? 'disabledText' : 'text'} name>{title}</AppText>
        </View>
        {description && <AppText variant="caption" tone="textMuted">{description}</AppText>}
      </View>
      {detail && <AppText variant="number" tone="textMuted">{detail}</AppText>}
      {trailing}
      {checked !== undefined && <View style={{ minWidth: theme.size.icon * scale }}>{checked && <Icon name="selected" tone="accent" scale={scale} />}</View>}
      {chevron && !large && <Icon name="forward" tone="disabledText" size="small" scale={scale} />}
    </>
  );
  const style = {
    minHeight: theme.size.control,
    paddingVertical: theme.space.sm,
    gap: theme.space.lg,
    flexDirection: 'row',
    alignItems: 'center',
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
