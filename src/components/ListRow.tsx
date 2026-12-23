import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '../theme';
import { AppText, useTextScale } from './AppText';
import { Icon } from './Icon';

type ListRowProps = {
  title: string;
  description?: string;
  // leading は左の目印（焙煎度の色、国旗）、trailing は右の目印（国旗）。どちらも読み上げからは隠したもの。
  // leading が null の行も目印の幅を空け、同じ一覧の名前の左端をそろえる。省略すると幅を空けない。
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress: () => void;
  // checked は選ぶ一覧の行で、選択中かどうか。選択中はチェックの印で示す。
  checked?: boolean;
  accessibilityLabel?: string;
  accessibilityValue?: string;
  accessibilityHint?: string;
};

// 一覧の行。線で区切らず、行の高さと余白でまとまりを作る。
export function ListRow({ title, description, leading, trailing, onPress, checked, accessibilityLabel, accessibilityValue, accessibilityHint }: ListRowProps) {
  const theme = useTheme();
  const scale = useTextScale('label');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLanguage="ja-JP"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityValue={accessibilityValue === undefined ? undefined : { text: accessibilityValue }}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected: checked }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: theme.space.sm, minHeight: description === undefined ? theme.size.button : theme.size.row,
        paddingVertical: theme.space.sm, opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
      })}
    >
      {leading !== undefined && <View style={{ minWidth: theme.size.leading - theme.space.sm }}>{leading}</View>}
      <View style={{ flex: 1 }}>
        <AppText variant="label" name>{title}</AppText>
        {description && <AppText variant="caption" tone="textMuted">{description}</AppText>}
      </View>
      {trailing}
      {checked !== undefined && <View style={{ minWidth: theme.size.iconSmall * scale }}>{checked && <Icon name="selected" tone="text" size="small" scale={scale} />}</View>}
    </Pressable>
  );
}
