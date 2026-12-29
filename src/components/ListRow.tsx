import type { ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useTheme, type IconName } from '../theme';
import { AppText, useTextScale } from './AppText';
import { SurfacePressable } from './Cell';
import { Icon } from './Icon';

type ListRowProps = {
  title: string;
  // description は名前の下に置く 2 行目。省略すると、行を名前だけの高さにする。
  description?: ReactNode;
  // leading は左の目印（国旗、焙煎度の色）、trailing は右に添えるもの（味わいの印、日付）。目印は読み上げからは隠したもの。
  // leading が null の行も目印の幅を空け、同じ一覧の名前の左端をそろえる。省略すると幅を空けない。
  leading?: ReactNode;
  trailing?: ReactNode;
  // onPress がなければ、読むだけの行にする。
  onPress?: () => void;
  // mark は右端の印。next は次の画面へ進む行、outside はアプリの外で開く行。
  mark?: Extract<IconName, 'next' | 'outside'>;
  // danger は、消す操作。
  danger?: boolean;
  // busy は処理中。見た目を変えずに、押しても受けない。
  busy?: boolean;
  // checked は選ぶ一覧の行で、選択中かどうか。選択中はチェックの印で示す。
  checked?: boolean;
  // action は行の右端に置く、行とは別に押せるアイコンのボタン。アイコンの右端を行の内側の右端にそろえる。
  action?: ReactNode;
  accessibilityLabel?: string;
  accessibilityValue?: string;
  accessibilityHint?: string;
};

// 一覧の行。まとまりの面（CellGroup）の中に並べる。
// 押せる要素の中は読み上げが 1 つになるので、action は、行の右端に空けた場所へ重ねる。
export function ListRow({ title, description, leading, trailing, onPress, mark, danger = false, busy = false, checked, action, accessibilityLabel, accessibilityValue, accessibilityHint }: ListRowProps) {
  const theme = useTheme();
  const scale = useTextScale('label');
  const row = (
    <SurfacePressable
      look={onPress ? 'cell' : 'none'}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLanguage="ja-JP"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityValue={accessibilityValue === undefined ? undefined : { text: accessibilityValue }}
      accessibilityHint={accessibilityHint}
      accessibilityState={onPress && { selected: checked, busy }}
      disabled={onPress && busy}
      onPress={onPress}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: theme.space.md, minHeight: description === undefined ? theme.size.button : theme.size.row,
        paddingVertical: theme.space.sm, paddingLeft: theme.space.lg, paddingRight: theme.space.lg + (action ? theme.size.iconEdit + theme.space.md : theme.space.none),
      }}
    >
      {leading !== undefined && <View style={{ minWidth: theme.size.leading - theme.space.md }}>{leading}</View>}
      <View style={{ flex: 1, gap: theme.space.hair }}>
        <AppText variant="label" tone={danger ? 'danger' : 'text'} name>{title}</AppText>
        {description}
      </View>
      {trailing}
      {mark && <Icon name={mark} size="mark" scale={scale} />}
      {checked !== undefined && <View style={{ minWidth: theme.size.iconSmall * scale }}>{checked && <Icon name="selected" tone="text" size="small" scale={scale} />}</View>}
    </SurfacePressable>
  );
  if (!action) return row;
  return (
    <View>
      {row}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, right: theme.space.lg - (theme.size.touch - theme.size.iconEdit) / 2, justifyContent: 'center' }}>{action}</View>
    </View>
  );
}

// 行の 2 行目に並べる短い値。値ごとの列で、行どうしの縦をそろえる。date があれば先頭に置く。大きな文字では列をそろえず、入る所で折り返す。
export function RowFacts({ date, facts }: { date?: string; facts: readonly string[] }) {
  const { layout, size, space } = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= layout.stackFontScale;
  const columns = [...(date === undefined ? [] : [{ text: date, width: size.date }]), ...facts.map((text) => ({ text, width: size.fact }))];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: stacked ? space.lg : space.none }}>
      {columns.map(({ text, width }, index) => <AppText key={index} variant="caption" tone="textMuted" style={!stacked && { minWidth: width }}>{text}</AppText>)}
    </View>
  );
}
