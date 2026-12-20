import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { SectionHeading } from './ListRow';
import { TextField } from './TextField';
import { validateConditions, type ConditionsForm } from './conditions';

function Pair({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.md }}>{children}</View>;
}

export function ConditionsEditor({ form, onChange, disabled }: { form: ConditionsForm; onChange: (form: ConditionsForm) => void; disabled: boolean }) {
  const theme = useTheme();
  const result = validateConditions(form);
  const errors = result.valid ? {} : result.errors;
  // 空欄の手順は未入力として案内し、入力した値の誤りだけを赤く示す。
  const pourMissing = !result.valid && result.pourMissing;
  const half = { flexGrow: 1, flexBasis: theme.layout.halfBasis };
  const field = (key: 'beanWeight' | 'waterWeight' | 'grind' | 'waterTemp', label: string) => (
    <View style={half}>
      <TextField label={label} value={form[key]} onChangeText={(value) => onChange({ ...form, [key]: value })} inputMode="decimal" editable={!disabled} error={errors[key]} />
    </View>
  );
  const changePour = (index: number, key: 'time' | 'water', value: string) => onChange({ ...form, pours: form.pours.map((pour, position) => position === index ? { ...pour, [key]: value } : pour) });
  return (
    <View style={{ gap: theme.space.xl }}>
      <View style={{ gap: theme.space.lg }}>
        <Pair>{field('beanWeight', '豆量（g）')}{field('waterWeight', '湯量（g）')}</Pair>
        <Pair>{field('grind', '挽き目（任意）')}{field('waterTemp', '湯温（℃・任意）')}</Pair>
        <AppText variant="caption" tone="textMuted">挽き目は数値が小さいほど細かい目盛り。空欄なら未設定です。</AppText>
      </View>
      <View style={{ gap: theme.space.lg }}>
        <SectionHeading title="注湯の手順" description="任意。経過秒と、そこまでに注ぐ累計湯量を入れます。" />
        {form.pours.map((pour, index) => (
          <View key={index} style={{ gap: theme.space.sm, padding: theme.space.lg, borderRadius: theme.radius.md, backgroundColor: theme.colors.surface }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: theme.space.sm }}>
              <AppText variant="label">{index + 1} 投目</AppText>
              <Button label="この手順を削除" accessibilityLabel={`${index + 1} 投目の手順を削除`} variant="quiet" disabled={disabled} style={{ paddingHorizontal: theme.space.none }} onPress={() => onChange({ ...form, pours: form.pours.filter((_, position) => position !== index) })} />
            </View>
            <Pair>
              <View style={half}>
                <TextField label="経過秒" accessibilityLabel={`${index + 1} 投目の経過秒`} value={pour.time} onChangeText={(value) => changePour(index, 'time', value)} inputMode="numeric" editable={!disabled} />
              </View>
              <View style={half}>
                <TextField label="累計湯量（g）" accessibilityLabel={`${index + 1} 投目の累計湯量、グラム`} value={pour.water} onChangeText={(value) => changePour(index, 'water', value)} inputMode="decimal" editable={!disabled} />
              </View>
            </Pair>
          </View>
        ))}
        {errors.pours && <AppText tone={pourMissing ? 'textMuted' : 'danger'} accessibilityRole={pourMissing ? undefined : 'alert'}>{errors.pours}</AppText>}
        <Button label="手順を追加" variant="secondary" disabled={disabled} onPress={() => onChange({ ...form, pours: [...form.pours, { time: '', water: '' }] })} />
      </View>
    </View>
  );
}
