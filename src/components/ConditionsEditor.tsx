import { View } from 'react-native';
import { AppText } from './AppText';
import { Button } from './Button';
import { SectionHeading } from './ListRow';
import { TextField } from './TextField';
import { useTheme } from '@/theme';
import { validateConditions, type ConditionsForm } from './conditions';

export function ConditionsEditor({ form, onChange, disabled }: { form: ConditionsForm; onChange: (form: ConditionsForm) => void; disabled: boolean }) {
  const theme = useTheme();
  const result = validateConditions(form);
  const errors = result.valid ? {} : result.errors;
  const field = (key: 'beanWeight' | 'waterWeight' | 'grind' | 'waterTemp', label: string, hint?: string) => (
    <TextField label={label} value={form[key]} onChangeText={(value) => onChange({ ...form, [key]: value })} inputMode="decimal" editable={!disabled} error={errors[key]} hint={hint} />
  );
  const changePour = (index: number, key: 'time' | 'water', value: string) => onChange({ ...form, pours: form.pours.map((pour, position) => position === index ? { ...pour, [key]: value } : pour) });
  return (
    <View style={{ gap: theme.space.xl }}>
      {field('beanWeight', '豆量（g）')}
      {field('waterWeight', '湯量（g）')}
      {field('grind', '挽き目（任意）', '数値が小さいほど細かい目盛り。空欄なら未設定です。')}
      {field('waterTemp', '湯温（℃・任意）')}
      <SectionHeading title="注湯の手順" description="手順は任意です。経過秒と、その時点までに注ぐ累計湯量を入れてください。" />
      {form.pours.map((pour, index) => (
        <View key={index} style={{ gap: theme.space.md, borderTopWidth: theme.borderWidth.regular, borderTopColor: theme.colors.divider, paddingTop: theme.space.lg }}>
          <AppText variant="label">{index + 1} 投目</AppText>
          <TextField label="経過秒" accessibilityLabel={`${index + 1} 投目の経過秒`} value={pour.time} onChangeText={(value) => changePour(index, 'time', value)} inputMode="numeric" editable={!disabled} />
          <TextField label="累計湯量（g）" accessibilityLabel={`${index + 1} 投目の累計湯量、グラム`} value={pour.water} onChangeText={(value) => changePour(index, 'water', value)} inputMode="decimal" editable={!disabled} />
          <Button label="この手順を削除" accessibilityLabel={`${index + 1} 投目の手順を削除`} variant="quiet" disabled={disabled} onPress={() => onChange({ ...form, pours: form.pours.filter((_, position) => position !== index) })} />
        </View>
      ))}
      {errors.pours && <AppText tone="danger" accessibilityRole="alert">{errors.pours}</AppText>}
      <Button label="手順を追加" variant="secondary" disabled={disabled} onPress={() => onChange({ ...form, pours: [...form.pours, { time: '', water: '' }] })} />
    </View>
  );
}
