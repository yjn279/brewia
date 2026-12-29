import { useState, type ComponentProps, type ReactNode } from 'react';
import { Keyboard, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme';
import { AppText, useTextScale } from './AppText';
import { CellGroup, CellSurface, FieldName, FROM_PHOTO, OutsideGroup, SurfacePressable } from './Cell';
import { Fade } from './Fade';
import { Header } from './Header';
import { Icon, IconButton } from './Icon';
import { ListRow } from './ListRow';
import { Screen } from './Screen';
import { Sheet } from './Sheet';

type ChoiceCellProps = {
  // label は読み上げの名前、spoken は選んでいる値の読み上げ。
  label: string;
  spoken: string;
  // name は値の上に出す名前。inline なら、値を名前の右に並べた低い面にする。大きな文字では、どちらも上に出す。
  name: string;
  inline?: boolean;
  // hint は、押すと何が起きるかの読み上げ。
  hint?: string;
  // fromPhoto は、値が写真から入ったままの欄。
  fromPhoto?: boolean;
  // trailing は山形の左に添える印。読み上げの要素を持てる。
  trailing?: ReactNode;
  disabled?: boolean;
  // locked は、読むだけのとき（計測中）。文字は同じ位置のまま、面と印と山形だけが薄れて消える。
  locked?: boolean;
  // barren は、選べる値が 1 つもない絞り込みの欄。面と文字のうすい色と、山形のないことで、押せないことを示す。
  barren?: boolean;
  // clear があると、選んでいることを茶色の面で示し、山形の代わりに、押すと onPress を呼ぶ ⊗ を出す。label はその読み上げ。
  clear?: { label: string; onPress: () => void };
  // maxScale は、値の文字と印の拡大の上限を、本文の上限に代えて決めるとき。
  maxScale?: number;
  // sheet は、押すと下から出す、選択肢の面。
  sheet: (state: { open: boolean; onClose: () => void }) => ReactNode;
  children: ReactNode;
};

// 押すと選択肢の面が開く面。名前と、選んでいる値（children）を置き、右の上下の山形で、選び直せることを示す。
// 押せる要素の中は読み上げが 1 つになるので、印を別に読めるように、面いっぱいの押せる要素の上に、指を受けない文字と印を重ねる。
export function ChoiceCell({ label, spoken, name, inline = false, hint = '選択肢を開きます', fromPhoto = false, trailing, disabled = false, locked: reading = false, barren = false, clear, maxScale, sheet, children }: ChoiceCellProps) {
  const theme = useTheme();
  const scale = useTextScale('body', maxScale);
  const nameScale = useTextScale('caption');
  const { fontScale } = useWindowDimensions();
  const beside = inline && fontScale < theme.layout.stackFontScale;
  const [open, setOpen] = useState(false);
  const locked = reading || barren;
  return (
    <View style={{ flexGrow: 1 }}>
      <CellSurface shown={!reading} tone={barren ? 'disabledSurface' : clear ? 'primary' : 'surface'} />
      <SurfacePressable
        look={locked || clear ? 'none' : 'cell'}
        accessibilityRole={locked ? 'text' : 'button'}
        accessibilityLanguage="ja-JP"
        accessibilityLabel={label}
        accessibilityValue={{ text: spoken }}
        accessibilityHint={locked ? undefined : [fromPhoto && FROM_PHOTO, hint].filter(Boolean).join('。')}
        accessibilityState={locked ? undefined : { disabled, expanded: open }}
        disabled={locked ? undefined : disabled}
        onPress={locked ? undefined : () => { Keyboard.dismiss(); setOpen(true); }}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={{
        flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: theme.space.xs,
        minHeight: beside ? theme.size.touch : theme.size.field, paddingVertical: beside ? theme.space.sm : theme.size.fieldInset, paddingHorizontal: theme.space.lg,
      }}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ flex: 1 }, beside ? { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm } : { gap: theme.space.hair }]}>
          <View style={beside && { minWidth: theme.size.choiceName * nameScale }}><FieldName label={name} selected={clear !== undefined} disabled={barren} fromPhoto={fromPhoto} /></View>
          <View style={[{ flexDirection: 'row', alignItems: 'center', gap: theme.space.sm }, beside && { flex: 1 }]}>{children}</View>
        </View>
        <Fade>
          {!locked && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.md }}>
              {trailing}
              {clear ? <View style={{ width: theme.size.iconSmall * scale }} /> : <Icon name="choose" size="mark" scale={scale} />}
            </View>
          )}
        </Fade>
      </View>
      {/* ⊗ の真ん中を、山形の真ん中とそろえる。 */}
      {clear && (
        <Pressable accessibilityRole="button" accessibilityLanguage="ja-JP" accessibilityLabel={clear.label} onPress={clear.onPress}
          style={({ pressed }) => ({
            position: 'absolute', top: 0, right: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: theme.space.lg - (theme.size.iconSmall - theme.size.iconMark) / 2,
            opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
          })}>
          <Icon name="clear" tone="selectedMuted" size="small" scale={scale} />
        </Pressable>
      )}
      {!locked && <OutsideGroup>{sheet({ open, onClose: () => setOpen(false) })}</OutsideGroup>}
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
            {section && <AppText variant="caption" tone="textMuted" accessibilityRole="header">{section}</AppText>}
            <CellGroup>{rows}</CellGroup>
          </View>
        ))}
      </View>
    </Screen>
  );
}

// 名前と、選んだ値（目印と名前）の面。mark は選んだ値の前の目印。
// empty は選んでいないときの語で、省略すると「-」（読み上げは「未選択」）。filters は一覧を絞り込む欄で、選んでいる間は茶色の面になり、右端の ⊗ で選んでいない状態に戻せる。選べる値が 1 つもなければ、うすい色の、押せない「-」になる。
export function SelectField<Value extends string>({ label, value, options, empty, mark, filters = false, fromPhoto, maxScale, onChange, disabled }: {
  label: string; value: Value | null; options: readonly SelectOption<Value>[]; empty?: string; mark?: ReactNode; filters?: boolean; fromPhoto?: boolean; maxScale?: number;
  onChange: (value: Value | null) => void; disabled?: boolean;
}) {
  const selected = options.find((option) => option.value === value);
  if (value !== null && !selected) throw new RangeError(`${label}の値が選択肢にありません。`);
  const emptyLabel = empty ?? '未選択';
  const barren = filters && options.length === 0;
  const clear = filters && selected ? { label: `${label}の絞り込みを解除`, onPress: () => onChange(null) } : undefined;
  return (
    <ChoiceCell label={label} name={label} spoken={selected?.title ?? (barren ? 'なし' : emptyLabel)} fromPhoto={fromPhoto} disabled={disabled} barren={barren} clear={clear} maxScale={maxScale} sheet={({ open, onClose }) => (
      <Sheet open={open} onClose={onClose}>
        <OptionList title={label} value={value} options={options} emptyTitle={empty} emptyLabel={emptyLabel} onClose={onClose} onChoose={(chosen) => { onChange(chosen); onClose(); }} />
      </Sheet>
    )}>
      {mark}
      <AppText name maxScale={maxScale} tone={barren ? 'disabledText' : clear ? 'onPrimary' : 'text'}>{selected?.title ?? (barren ? undefined : empty) ?? '-'}</AppText>
    </ChoiceCell>
  );
}
