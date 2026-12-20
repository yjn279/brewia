import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SymbolView } from 'expo-symbols';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { ListRow } from './ListRow';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';

export type SelectOption<Value extends string> = { value: Value; label: string; description?: string };

export type OptionSheetProps<Value extends string> = {
  title: string;
  open: boolean;
  value: Value | null;
  options: readonly SelectOption<Value>[];
  onChoose: (value: Value | null) => void;
  onClose: () => void;
  allowEmpty: boolean;
};

// 選択肢を下から出す一覧。選ぶと閉じる。
export function OptionSheet<Value extends string>({ title, open, value, options, onChoose, onClose, allowEmpty }: OptionSheetProps<Value>) {
  if (new Set(options.map((option) => option.value)).size !== options.length) throw new Error(`${title}の選択肢の値が重複しています。`);
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaProvider accessibilityViewIsModal onAccessibilityEscape={onClose}>
        <Screen footer={<Button label="閉じる" variant="secondary" onPress={onClose} />}>
          <ScreenHeader title={`${title}を選択`} />
          <View>
            {allowEmpty && <ListRow title="未選択" selected={value === null} detail={value === null ? '選択中' : undefined} onPress={() => onChoose(null)} />}
            {options.map((option) => (
              <ListRow key={option.value} title={option.label} description={option.description} selected={value === option.value} detail={value === option.value ? '選択中' : undefined} onPress={() => onChoose(option.value)} />
            ))}
          </View>
        </Screen>
      </SafeAreaProvider>
    </Modal>
  );
}

export type SelectFieldProps<Value extends string> = {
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
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  if (value !== null && !selected) throw new RangeError(`${label}の値が選択肢にありません。`);
  return (
    <View style={{ gap: theme.space.sm }}>
      <AppText variant="label">{label}</AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLanguage="ja-JP"
        accessibilityLabel={label}
        accessibilityValue={{ text: selected?.label ?? '未選択' }}
        accessibilityHint={error ? `エラー。${error}。選択肢を開きます` : '選択肢を開きます'}
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({
          minHeight: theme.size.control,
          paddingHorizontal: theme.space.lg,
          paddingVertical: theme.space.md,
          borderRadius: theme.radius.md,
          borderWidth: theme.borderWidth.regular,
          borderColor: error ? theme.colors.danger : theme.colors.border,
          backgroundColor: disabled ? theme.colors.disabledSurface : theme.colors.surface,
          opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space.md,
        })}
      >
        <AppText tone={disabled ? 'disabledText' : selected ? 'text' : 'textMuted'} style={{ flex: 1 }}>{selected?.label ?? '未選択'}</AppText>
        <SymbolView name="chevron.up.chevron.down" tintColor={theme.colors.textMuted} size={theme.size.chevron} weight="semibold" />
      </Pressable>
      {error && <AppText variant="caption" tone="danger" accessibilityRole="alert">{error}</AppText>}
      <OptionSheet title={label} open={open} value={value} options={options} allowEmpty={allowEmpty} onClose={() => setOpen(false)} onChoose={(next) => { onChange(next); setOpen(false); }} />
    </View>
  );
}
