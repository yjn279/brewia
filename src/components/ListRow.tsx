import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme';
import { AppText, useTextScale } from './AppText';
import { SurfacePressable } from './Cell';
import { Icon } from './Icon';

type ListRowProps = {
  title: string;
  // description は名前の下に置く 2 行目。null の行も 2 行ぶんの高さにし、同じ一覧の行の高さをそろえる。省略すると名前だけの高さにする。
  description?: ReactNode;
  // leading は左の目印（焙煎度の色、国旗、味わいの印）、trailing は右に添えるもの（国旗、日付）。目印は読み上げからは隠したもの。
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
    <SurfacePressable
      look="row"
      accessibilityRole="button"
      accessibilityLanguage="ja-JP"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityValue={accessibilityValue === undefined ? undefined : { text: accessibilityValue }}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected: checked }}
      onPress={onPress}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: theme.space.md, minHeight: description === undefined ? theme.size.button : theme.size.row,
        paddingVertical: theme.space.sm,
      }}
    >
      {leading !== undefined && <View style={{ minWidth: theme.size.leading - theme.space.md }}>{leading}</View>}
      <View style={{ flex: 1, gap: theme.space.hair }}>
        <AppText variant="label" name>{title}</AppText>
        {description}
      </View>
      {trailing}
      {checked !== undefined && <View style={{ minWidth: theme.size.iconSmall * scale }}>{checked && <Icon name="selected" tone="text" size="small" scale={scale} />}</View>}
    </SurfacePressable>
  );
}
