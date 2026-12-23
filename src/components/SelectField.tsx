import { useState, type ReactNode } from 'react';
import { Keyboard, Modal, Pressable, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { AppText, useTextScale } from './AppText';
import { CellSurface } from './Cell';
import { Fade } from './Fade';
import { Icon, IconButton } from './Icon';
import { ListRow } from './ListRow';
import { Screen } from './Screen';
import { ScreenTitle } from './ScreenHeader';

type ChoiceCellProps<Value extends string> = Omit<OptionSheetProps<Value>, 'open' | 'onClose' | 'title'> & {
  // label は読み上げの名前、title は選択肢の一覧の見出し、spoken は選んでいる値の読み上げ。
  label: string;
  title: string;
  spoken: string;
  // name は面の上に出す名前。なければ値だけの面にする。
  name?: string;
  disabled?: boolean;
  // locked は選び直せない間（計測中と抽出の確定）。文字は同じ位置のまま、面と山形だけが薄れて消える。
  locked?: boolean;
  children: ReactNode;
};

// 押すと選択肢の一覧が開く面。右の上下の山形で、選び直せることを示す。children は選んでいる値。
export function ChoiceCell<Value extends string>({ label, title, spoken, name, disabled = false, locked = false, children, onChoose, ...sheet }: ChoiceCellProps<Value>) {
  const theme = useTheme();
  const scale = useTextScale('body');
  const [open, setOpen] = useState(false);
  return (
    <View style={{ flexGrow: 1 }}>
      <CellSurface shown={!locked} />
      <Pressable
        accessibilityRole={locked ? 'text' : 'button'}
        accessibilityLanguage="ja-JP"
        accessibilityLabel={label}
        accessibilityValue={{ text: spoken }}
        accessibilityHint={locked ? undefined : '選択肢を開きます'}
        accessibilityState={locked ? undefined : { disabled, expanded: open }}
        disabled={locked ? undefined : disabled}
        onPress={locked ? undefined : () => { Keyboard.dismiss(); setOpen(true); }}
        style={({ pressed }) => ({
          flexGrow: 1, justifyContent: 'center', gap: theme.space.hair,
          minHeight: name === undefined ? theme.size.bean : theme.size.field, paddingVertical: theme.space.sm,
          paddingLeft: theme.space.lg, paddingRight: name === undefined ? theme.space.lg : theme.space.md,
          opacity: pressed && !locked ? theme.opacity.pressed : theme.opacity.resting,
        })}
      >
        {name !== undefined && <AppText variant="caption" tone="textMuted">{name}</AppText>}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.sm }}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: theme.space.sm }}>{children}</View>
          <Fade>{!locked && <Icon name="choose" size="mark" scale={scale} />}</Fade>
        </View>
      </Pressable>
      {!locked && <OptionSheet {...sheet} title={title} open={open} onClose={() => setOpen(false)} onChoose={(value) => { onChoose(value); setOpen(false); }} />}
    </View>
  );
}

// 選択肢。行の見え方は ListRow と同じ。
type SelectOption<Value extends string> = {
  value: Value; title: string; description?: string; leading?: ReactNode; trailing?: ReactNode; accessibilityLabel?: string;
};

type OptionSheetProps<Value extends string> = {
  title: string;
  open: boolean;
  value: Value | null;
  options: readonly SelectOption<Value>[];
  onChoose: (value: Value | null) => void;
  onClose: () => void;
  // emptyLabel は、先頭に置く「-」の行（選ばない）の読み上げのラベル。
  emptyLabel: string;
};

// 選択肢を下から出す一覧。選ぶと閉じる。見出しは項目の 1 語、選択中はチェックの印、選ばないは「-」。
// 閉じるのは、下へのスワイプか上端の閉じるボタン。
function OptionSheet<Value extends string>({ title, open, value, options, onChoose, onClose, emptyLabel }: OptionSheetProps<Value>) {
  if (new Set(options.map((option) => option.value)).size !== options.length) throw new Error(`${title}の選択肢の値が重複しています。`);
  const marked = options.some((option) => option.leading !== undefined);
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaProvider accessibilityViewIsModal onAccessibilityEscape={onClose}>
        <Screen>
          <ScreenTitle title={title} action={<IconButton icon="close" label="閉じる" onPress={onClose} />} />
          <ListRow title="-" leading={marked ? null : undefined} accessibilityLabel={emptyLabel} checked={value === null} onPress={() => onChoose(null)} />
          {options.map(({ value: optionValue, ...row }) => (
            <ListRow key={optionValue} {...row} checked={value === optionValue} onPress={() => onChoose(optionValue)} />
          ))}
        </Screen>
      </SafeAreaProvider>
    </Modal>
  );
}

// 名前と、選んだ値（目印と名前。未選択は「-」）の面。mark は選んだ値の前の目印。
export function SelectField<Value extends string>({ label, value, options, mark, onChange, disabled }: {
  label: string; value: Value | null; options: readonly SelectOption<Value>[]; mark?: ReactNode; onChange: (value: Value | null) => void; disabled?: boolean;
}) {
  const selected = options.find((option) => option.value === value);
  if (value !== null && !selected) throw new RangeError(`${label}の値が選択肢にありません。`);
  return (
    <ChoiceCell label={label} title={label} name={label} spoken={selected?.title ?? '未選択'} value={value} options={options} emptyLabel="未選択" disabled={disabled} onChoose={onChange}>
      {mark}
      <AppText name>{selected?.title ?? '-'}</AppText>
    </ChoiceCell>
  );
}
