import { View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { stepNumber, validateNumberStep, type NumberStepOptions } from './number-step';

export type NumberFieldProps = NumberStepOptions & {
  label: string;
  unit: string;
  value: number | null;
  onChange: (value: number | null) => void;
  disabled?: boolean;
  error?: string;
};

export function NumberField({ label, unit, value, onChange, disabled = false, error, ...options }: NumberFieldProps) {
  const theme = useTheme();
  validateNumberStep(value, options);
  const description = value === null ? '未設定' : `${value} ${unit}`;
  return (
    <View style={{ gap: theme.space.sm }}>
      <AppText variant="label">{label}</AppText>
      <AppText variant="number" accessibilityLabel={`${label}、${description}`}>{description}</AppText>
      <View style={{ flexDirection: 'row', gap: theme.space.sm }}>
        {([-1, 1] as const).map((direction) => (
          <Button
            key={direction}
            label={`${direction === -1 ? '−' : '＋'} ${options.step}`}
            accessibilityLabel={value === null ? `${label}を${options.initialValue} ${unit}に設定` : `${label}を${options.step} ${unit}${direction === -1 ? '減らす' : '増やす'}`}
            variant="secondary"
            disabled={disabled || (value !== null && (direction === -1 ? value <= options.min : value >= options.max))}
            onPress={() => onChange(stepNumber(value, direction, options))}
            style={{ flex: 1 }}
          />
        ))}
      </View>
      {value === null ? <AppText variant="caption" tone="textMuted">増減ボタンで {options.initialValue} {unit} に設定</AppText> : (
        <Button label="未設定に戻す" accessibilityLabel={`${label}を未設定に戻す`} variant="quiet" disabled={disabled} onPress={() => onChange(null)} />
      )}
      {error && <AppText variant="caption" tone="danger" accessibilityRole="alert">{error}</AppText>}
    </View>
  );
}
