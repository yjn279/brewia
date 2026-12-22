import { useState, type ReactNode } from 'react';
import { Keyboard, Modal, Pressable, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { AppText, useTextScale } from './AppText';
import { useInFieldRow } from './FormGroup';
import { Icon, IconButton } from './Icon';
import { ListRow } from './ListRow';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';

// leading・trailing は行の目印（ListRow と同じ）。accessibilityLabel は目印の意味を言葉で足すときに使う。
type SelectOption<Value extends string> = {
  value: Value; label: string; description?: string; leading?: ReactNode; trailing?: ReactNode; accessibilityLabel?: string;
};

type OptionSheetProps<Value extends string> = {
  title: string;
  open: boolean;
  value: Value | null;
  options: readonly SelectOption<Value>[];
  onChoose: (value: Value | null) => void;
  onClose: () => void;
  // emptyLabel があると、先頭に「-」の行（選ばない）を置き、その読み上げのラベルにする。
  emptyLabel?: string;
};

// 選択肢を下から出す一覧。選ぶと閉じる。見出しは項目の 1 語、選択中はチェックの印、選ばないは「-」。
// 一覧は見出しのすぐ下から始める（見出しと先頭の行の間は、行どうしの間と同じくらいの余白）。
// 閉じるのは、下へのスワイプか上端の閉じるボタン。
export function OptionSheet<Value extends string>({ title, open, value, options, onChoose, onClose, emptyLabel }: OptionSheetProps<Value>) {
  const theme = useTheme();
  if (new Set(options.map((option) => option.value)).size !== options.length) throw new Error(`${title}の選択肢の値が重複しています。`);
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaProvider accessibilityViewIsModal onAccessibilityEscape={onClose}>
        <Screen contentStyle={{ gap: theme.space.none }}>
          <ScreenHeader title={title} actions={<IconButton icon="close" label="閉じる" tone="textMuted" onPress={onClose} />} />
          <View>
            {emptyLabel !== undefined && <ListRow title="-" accessibilityLabel={emptyLabel} checked={value === null} onPress={() => onChoose(null)} />}
            {options.map((option) => (
              <ListRow key={option.value} title={option.label} description={option.description} leading={option.leading} trailing={option.trailing} accessibilityLabel={option.accessibilityLabel} checked={value === option.value} onPress={() => onChoose(option.value)} />
            ))}
          </View>
        </Screen>
      </SafeAreaProvider>
    </Modal>
  );
}

type SelectFieldProps<Value extends string> = {
  label: string;
  value: Value | null;
  options: readonly SelectOption<Value>[];
  onChange: (value: Value | null) => void;
  disabled?: boolean;
  allowEmpty?: boolean;
  error?: string;
};

export function SelectField<Value extends string>({ label, value, options, onChange, disabled = false, allowEmpty = true, error }: SelectFieldProps<Value>) {
  const theme = useTheme();
  // 選んだ値の目印は名前の 1 行目の高さの中央に置き、名前は目印の右で折り返す（ListRow と同じ）。
  const scale = useTextScale('body');
  // 2 列の行の中では、枠を列の高さいっぱいに伸ばし、隣の欄と下端をそろえる。
  const fill = useInFieldRow();
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  if (value !== null && !selected) throw new RangeError(`${label}の値が選択肢にありません。`);
  return (
    <View style={{ gap: theme.space.sm, flexGrow: fill ? 1 : 0 }}>
      <AppText variant="overline" tone="textMuted">{label}</AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLanguage="ja-JP"
        accessibilityLabel={label}
        accessibilityValue={{ text: selected?.label ?? '未選択' }}
        accessibilityHint={error ? `エラー。${error}。選択肢を開きます` : '選択肢を開きます'}
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => { Keyboard.dismiss(); setOpen(true); }}
        style={({ pressed }) => ({
          flexGrow: fill ? 1 : 0,
          minHeight: theme.size.control,
          paddingLeft: theme.space.lg,
          paddingRight: theme.space.sm,
          paddingVertical: theme.space.sm,
          borderRadius: theme.radius.md,
          borderWidth: theme.borderWidth.regular,
          borderColor: error ? theme.colors.danger : theme.colors.border,
          backgroundColor: disabled ? theme.colors.disabledSurface : theme.colors.background,
          opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space.sm,
        })}
      >
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: theme.space.xs }}>
          {selected?.leading && <View style={{ minHeight: theme.typography.body.lineHeight * scale, justifyContent: 'center' }}>{selected.leading}</View>}
          <AppText tone={disabled ? 'disabledText' : 'text'} name>{selected?.label ?? ''}</AppText>
        </View>
        <Icon name="choose" tone="disabledText" size="small" scale={scale} />
      </Pressable>
      {error && <AppText variant="caption" tone="danger" accessibilityRole="alert">{error}</AppText>}
      <OptionSheet title={label} open={open} value={value} options={options} emptyLabel={allowEmpty ? '未選択' : undefined} onClose={() => setOpen(false)} onChoose={(next) => { onChange(next); setOpen(false); }} />
    </View>
  );
}
