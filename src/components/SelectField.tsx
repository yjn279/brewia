import { useState, type ComponentProps, type ReactNode } from 'react';
import { Keyboard, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme, type IconName, type TextTone } from '../theme';
import { AppText, useTextScale } from './AppText';
import { CellGroup, CellSurface, FieldName, FROM_PHOTO, OutsideGroup, SurfacePressable } from './Cell';
import { Fade } from './Fade';
import { Header } from './Header';
import { Icon, IconButton } from './Icon';
import { ListRow } from './ListRow';
import { Screen } from './Screen';
import { Sheet } from './Sheet';

type ChoiceProps = {
  // label は読み上げの名前、spoken は選んでいる値の読み上げ。
  label: string;
  spoken: string;
  // hint は、押すと何が起きるかの読み上げ。
  hint?: string;
  disabled?: boolean;
  // locked は、押せず、読むだけのとき。
  locked?: boolean;
  // sheet は、押すと下から出す、選択肢の面。
  sheet: (state: { open: boolean; onClose: () => void }) => ReactNode;
  // children は面に出す文字と印。
  children: ReactNode;
};

// 押すと選択肢の面が開く範囲。押している間の色は、この範囲だけに出る（plain なら変えない）。
// 押せる要素の中は読み上げが 1 つになるので、印を別に読めるように、範囲いっぱいの押せる要素の上に、指を受けない文字と印を重ねる。
function Choice({ label, spoken, hint = '選択肢を開きます', disabled = false, locked = false, plain = false, sheet, style, contentStyle, children }: ChoiceProps & {
  plain?: boolean; style?: StyleProp<ViewStyle>; contentStyle: ViewStyle;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={style}>
      <SurfacePressable
        look={locked || plain ? 'none' : 'cell'}
        accessibilityRole={locked ? 'text' : 'button'}
        accessibilityLanguage="ja-JP"
        accessibilityLabel={label}
        accessibilityValue={{ text: spoken }}
        accessibilityHint={locked ? undefined : hint}
        accessibilityState={locked ? undefined : { disabled, expanded: open }}
        disabled={locked ? undefined : disabled}
        onPress={locked ? undefined : () => { Keyboard.dismiss(); setOpen(true); }}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={contentStyle}>{children}</View>
      {!locked && <OutsideGroup>{sheet({ open, onClose: () => setOpen(false) })}</OutsideGroup>}
    </View>
  );
}

// 使う豆の行の、左右それぞれの押せる範囲。まとまりの面の中に置く。start と end は左右の内側の余白。
export function ChooserSide({ start, end, ...props }: ChoiceProps & { start: number; end: number }) {
  const { chooserRow } = useTheme();
  return (
    <Choice {...props} contentStyle={{
      flexGrow: 1, flexDirection: 'row', alignItems: 'center',
      minHeight: chooserRow.height, paddingVertical: chooserRow.inset, paddingLeft: start, paddingRight: end,
    }} />
  );
}

// 使う豆の行の、文字に添える印。shown でなくなると、場所を残して薄れて消える。
export function ChooserMark({ name, tone, shown = true, style }: { name: IconName; tone?: TextTone; shown?: boolean; style?: StyleProp<ViewStyle> }) {
  const { size } = useTheme();
  const scale = useTextScale('body');
  return (
    <View style={style}>
      <View style={{ width: size.iconMark * scale, alignItems: 'center' }}>
        <Fade>{shown && <Icon name={name} tone={tone} size="mark" scale={scale} />}</Fade>
      </View>
    </View>
  );
}

// 選択肢。行の見え方は ListRow と同じ。section は、選択肢をまとまりに分けるときの、その行のまとまりの見出し。null は見出しのないまとまり。
type SelectOption<Value extends string> = {
  value: Value; title: string; section?: string | null; description?: ReactNode; leading?: ReactNode; trailing?: ReactNode; action?: ReactNode; accessibilityLabel?: string;
};

// 選択肢の面の中身。まとまりごとに 1 枚の面に並べる。見出しは項目の 1 語、選択中はチェックの印、先頭の行が選ばないことで、emptyTitle がその語、emptyLabel が読み上げのラベル。footer は下の帯（主ボタン）、focus は一覧を送る位置。
export function OptionList<Value extends string>({ title, value, options, emptyTitle = '-', emptyLabel, footer, focus, onChoose, onClose }: {
  title: string; value: Value | null; options: readonly SelectOption<Value>[]; emptyTitle?: string; emptyLabel: string; footer?: ReactNode; focus?: ComponentProps<typeof Screen>['focus'];
  onChoose: (value: Value | null) => void; onClose: () => void;
}) {
  if (new Set(options.map((option) => option.value)).size !== options.length) throw new Error(`${title}の選択肢の値が重複しています。`);
  const { space } = useTheme();
  const marked = options.some((option) => option.leading !== undefined);
  const groups: { section?: string | null; rows: ReactNode[] }[] = [{
    rows: [<ListRow key="" title={emptyTitle} leading={marked ? null : undefined} accessibilityLabel={emptyLabel} checked={value === null} onPress={() => onChoose(null)} />],
  }];
  for (const { value: optionValue, section, ...row } of options) {
    if (section !== groups[groups.length - 1].section) groups.push({ section, rows: [] });
    groups[groups.length - 1].rows.push(<ListRow key={optionValue} {...row} checked={value === optionValue} onPress={() => onChoose(optionValue)} />);
  }
  return (
    <Screen footer={footer} focus={focus} header={<Header title={title}><IconButton icon="close" label="閉じる" onPress={onClose} /></Header>}>
      <View style={{ gap: space.xl }}>
        {groups.map(({ section, rows }, index) => (
          <View key={index} style={{ gap: space.sm }}>
            {section && <AppText variant="overline" tone="textMuted" accessibilityRole="header" style={{ paddingLeft: space.face }}>{section}</AppText>}
            <CellGroup>{rows}</CellGroup>
          </View>
        ))}
      </View>
    </Screen>
  );
}

// 名前と、選んだ値（目印と名前）の面。上に名前、下に値を置き、右の上下の山形で、選び直せることを示す。mark は選んだ値の前の目印。fromPhoto は、値が写真から入ったままの欄。
// empty は選んでいないときの語で、省略すると「-」（読み上げは「未選択」）。maxScale は、値の文字と印の拡大の上限を、本文の上限に代えて決めるとき。
// filters は一覧を絞り込む欄で、選んでいる間は茶色の面になり、右端の ⊗ で選んでいない状態に戻せる。選べる値が 1 つもなければ、うすい色の面と文字と、山形のないことで、押せないことを示す「-」になる。
export function SelectField<Value extends string>({ label, value, options, empty, mark, filters = false, fromPhoto = false, maxScale, onChange, disabled }: {
  label: string; value: Value | null; options: readonly SelectOption<Value>[]; empty?: string; mark?: ReactNode; filters?: boolean; fromPhoto?: boolean; maxScale?: number;
  onChange: (value: Value | null) => void; disabled?: boolean;
}) {
  const theme = useTheme();
  const scale = useTextScale('body', maxScale);
  const selected = options.find((option) => option.value === value);
  if (value !== null && !selected) throw new RangeError(`${label}の値が選択肢にありません。`);
  const emptyLabel = empty ?? '未選択';
  const barren = filters && options.length === 0;
  const clear = filters && selected !== undefined;
  return (
    <View style={{ flexGrow: 1 }}>
      <CellSurface tone={barren ? 'disabledSurface' : clear ? 'primary' : 'surface'} />
      <Choice label={label} spoken={selected?.title ?? (barren ? 'なし' : emptyLabel)} hint={[fromPhoto && FROM_PHOTO, '選択肢を開きます'].filter(Boolean).join('。')}
        disabled={disabled} locked={barren} plain={clear} style={{ flexGrow: 1 }}
        contentStyle={{
          flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: theme.space.xs,
          minHeight: theme.size.field, paddingVertical: theme.size.fieldInset, paddingHorizontal: theme.space.face,
        }}
        sheet={({ open, onClose }) => (
          <Sheet open={open} onClose={onClose}>
            <OptionList title={label} value={value} options={options} emptyTitle={empty} emptyLabel={emptyLabel} onClose={onClose} onChoose={(chosen) => { onChange(chosen); onClose(); }} />
          </Sheet>
        )}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flex: 1, gap: theme.space.hair }}>
          <FieldName label={label} selected={clear} disabled={barren} fromPhoto={fromPhoto} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.sm }}>
            {mark}
            <AppText name maxScale={maxScale} tone={barren ? 'disabledText' : clear ? 'onPrimary' : 'text'}>{selected?.title ?? (barren ? undefined : empty) ?? '-'}</AppText>
          </View>
        </View>
        {!barren && (clear ? <View style={{ width: theme.size.iconSmall * scale }} /> : <Icon name="choose" size="mark" scale={scale} />)}
      </Choice>
      {/* ⊗ の真ん中を、山形の真ん中とそろえる。 */}
      {clear && (
        <Pressable accessibilityRole="button" accessibilityLanguage="ja-JP" accessibilityLabel={`${label}の絞り込みを解除`} onPress={() => onChange(null)}
          style={({ pressed }) => ({
            position: 'absolute', top: 0, right: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: theme.space.face - (theme.size.iconSmall - theme.size.iconMark) / 2,
            opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
          })}>
          <Icon name="clear" tone="selectedMuted" size="small" scale={scale} />
        </Pressable>
      )}
    </View>
  );
}
