import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { ListRow, SectionHeading } from './ListRow';
import { Screen } from './Screen';

export type SelectOption<Value extends string> = { value: Value; label: string };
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
  if (new Set(options.map((option) => option.value)).size !== options.length) throw new Error(`${label}の選択肢の値が重複しています。`);
  const choose = (next: Value | null) => { onChange(next); setOpen(false); };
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
          padding: theme.space.lg,
          borderRadius: theme.radius.md,
          borderWidth: theme.borderWidth.regular,
          borderColor: error ? theme.colors.danger : theme.colors.border,
          backgroundColor: disabled ? theme.colors.disabledSurface : theme.colors.surface,
          opacity: pressed ? theme.opacity.pressed : theme.opacity.resting,
          gap: theme.space.xs,
        })}
      >
        <AppText tone={disabled ? 'disabledText' : 'text'}>{selected?.label ?? '未選択'}</AppText>
        <AppText variant="caption" tone="textMuted">選択する</AppText>
      </Pressable>
      {error && <AppText variant="caption" tone="danger" accessibilityRole="alert">{error}</AppText>}
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <SafeAreaProvider accessibilityViewIsModal onAccessibilityEscape={() => setOpen(false)}>
          <Screen footer={<Button label="閉じる" variant="secondary" onPress={() => setOpen(false)} />}>
            <SectionHeading title={`${label}を選択`} />
            <View>
              {allowEmpty && <ListRow title="未選択" selected={value === null} detail={value === null ? '選択中' : undefined} onPress={() => choose(null)} />}
              {options.map((option) => (
                <ListRow key={option.value} title={option.label} selected={value === option.value} detail={value === option.value ? '選択中' : undefined} onPress={() => choose(option.value)} />
              ))}
            </View>
          </Screen>
        </SafeAreaProvider>
      </Modal>
    </View>
  );
}
