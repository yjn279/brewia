import { View } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { FieldMark } from './ConditionFacts';
import { Icon, IconButton } from './Icon';
import { TextField } from './TextField';
import { formatClock } from '@/logic/timer';
import { validateConditions, type ConditionField, type ConditionsForm } from './conditions';

const fields: { field: ConditionField; label: string; unit?: string; inputMode: 'decimal' }[] = [
  { field: 'beanWeight', label: '豆量、グラム', unit: 'g', inputMode: 'decimal' },
  { field: 'waterWeight', label: '湯量、グラム', unit: 'g', inputMode: 'decimal' },
  { field: 'grind', label: '挽き目、数が小さいほど細かい', inputMode: 'decimal' },
  { field: 'waterTemp', label: '湯温、度', unit: '℃', inputMode: 'decimal' },
];

// 番号の丸。注湯の手順とラップで「何投目」を示す。
export function OrdinalBadge({ number, tone = 'textMuted' }: { number: number; tone?: 'textMuted' | 'accent' }) {
  const theme = useTheme();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{
      minWidth: theme.size.badge, minHeight: theme.size.badge, borderRadius: theme.radius.full, alignItems: 'center', justifyContent: 'center',
      borderWidth: theme.borderWidth.regular, borderColor: tone === 'accent' ? theme.colors.accent : theme.colors.border,
    }}>
      <AppText variant="caption" tone={tone}>{number}</AppText>
    </View>
  );
}

// 注湯の手順とラップの 1 行。番号の丸・経過時刻・累計湯量を並べ、言葉は読み上げに持たせる。
export function StepLine({ number, seconds, water, tone, label, value }: { number: number; seconds: number; water: number | null; tone: 'text' | 'accent'; label: string; value: string }) {
  const theme = useTheme();
  return (
    <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={label} accessibilityValue={{ text: value }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.lg, minHeight: theme.size.control }}>
      <OrdinalBadge number={number} tone={tone === 'accent' ? 'accent' : 'textMuted'} />
      <AppText variant="figure" tone={tone} style={{ flex: 1 }}>{formatClock(seconds)}</AppText>
      {water !== null && (
        <AppText>
          <AppText variant="figure" tone={tone}>{water}</AppText>
          <AppText variant="caption" tone="textMuted"> g</AppText>
        </AppText>
      )}
    </View>
  );
}

// 挽き目の向き。数字が小さい（↓）ほど細かく、大きい（↑）ほど粗い。提案の矢印と同じ向き。
function GrindScale() {
  const theme = useTheme();
  const side = (icon: 'down' | 'up', word: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.xs }}>
      <Icon name={icon} size="small" />
      <AppText variant="caption" tone="textMuted">{word}</AppText>
    </View>
  );
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      {side('down', '細')}
      {side('up', '粗')}
    </View>
  );
}

// 抽出条件の入力。項目はアイコンと欄の中の単位で示し、注湯の手順は 1 行 1 段で、番号・経過秒・累計湯量を並べる。
export function ConditionsEditor({ form, onChange, disabled }: { form: ConditionsForm; onChange: (form: ConditionsForm) => void; disabled: boolean }) {
  const theme = useTheme();
  const result = validateConditions(form);
  const errors = result.valid ? {} : result.errors;
  // 空欄の手順は未入力として欄の輪郭だけで示し、入力した値の誤りは文でも示す。
  const pourMissing = !result.valid && result.pourMissing;
  const half = { flexGrow: 1, flexBasis: theme.layout.halfBasis };
  const changePour = (index: number, key: 'time' | 'water', value: string) => onChange({ ...form, pours: form.pours.map((pour, position) => position === index ? { ...pour, [key]: value } : pour) });
  return (
    <View style={{ gap: theme.space.xxl }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.lg }}>
        {fields.map(({ field, label, unit, inputMode }) => (
          <View key={field} style={[half, { gap: theme.space.sm }]}>
            <TextField
              label={label}
              mark={<View style={{ minHeight: theme.size.icon, justifyContent: 'center' }}><FieldMark field={field} /></View>}
              value={form[field]}
              onChangeText={(value) => onChange({ ...form, [field]: value })}
              unit={unit}
              inputMode={inputMode}
              editable={!disabled}
              error={errors[field]}
              placeholder="—"
            />
            {field === 'grind' && <GrindScale />}
          </View>
        ))}
      </View>
      <View style={{ gap: theme.space.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Icon name="pours" /></View>
          <IconButton icon="add" label="手順を追加" disabled={disabled} onPress={() => onChange({ ...form, pours: [...form.pours, { time: '', water: '' }] })} />
        </View>
        {form.pours.map((pour, index) => {
          const number = index + 1;
          return (
            <View key={index} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.sm }}>
              <OrdinalBadge number={number} />
              <View style={{ flex: 1 }}>
                <TextField label={`${number} 投目の経過秒`} mark={null} value={pour.time} onChangeText={(value) => changePour(index, 'time', value)} unit="秒" inputMode="numeric" editable={!disabled} placeholder="—" missing={pourMissing && pour.time.trim() === ''} />
              </View>
              <View style={{ flex: 1 }}>
                <TextField label={`${number} 投目の累計湯量、グラム`} mark={null} value={pour.water} onChangeText={(value) => changePour(index, 'water', value)} unit="g" inputMode="decimal" editable={!disabled} placeholder="—" missing={pourMissing && pour.water.trim() === ''} />
              </View>
              <IconButton icon="remove" label={`${number} 投目の手順を削除`} tone="textMuted" disabled={disabled} onPress={() => onChange({ ...form, pours: form.pours.filter((_, position) => position !== index) })} />
            </View>
          );
        })}
        {errors.pours && !pourMissing && <AppText variant="caption" tone="danger" accessibilityRole="alert">{errors.pours}</AppText>}
      </View>
    </View>
  );
}
