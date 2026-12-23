import type { ReactNode } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme';
import { AppText, useTextScale } from './AppText';
import { FieldMark } from './ConditionFacts';
import { Icon } from './Icon';
import { TextField } from './TextField';
import { formatClock } from '@/logic/timer';
import { validateConditions, type ConditionField, type ConditionsForm } from './conditions';

// name は欄の上に出す名前、label は読み上げの名前。
const fields: { field: ConditionField; name: string; label: string; unit: string; inputMode: 'decimal' }[] = [
  { field: 'beanWeight', name: '豆量', label: '豆量、グラム', unit: 'g', inputMode: 'decimal' },
  { field: 'waterWeight', name: '湯量', label: '湯量、グラム', unit: 'g', inputMode: 'decimal' },
  { field: 'grind', name: '挽き目', label: '挽き目、クリック、数が小さいほど細かい', unit: 'クリック', inputMode: 'decimal' },
  { field: 'waterTemp', name: '湯温', label: '湯温、度', unit: '℃', inputMode: 'decimal' },
];

// 番号の丸。「何投目」を示す。
// 直径は theme の badge を下限に、拡大した数字の行の高さと枠が収まる大きさまで広げ、どの文字の大きさでも正円にする。
export function OrdinalBadge({ number, tone = 'textMuted' }: { number: number; tone?: 'textMuted' | 'accent' }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const scale = theme.maxFontScale.caption === 0 ? fontScale : Math.min(fontScale, theme.maxFontScale.caption);
  const diameter = Math.max(theme.size.badge, Math.ceil(theme.typography.caption.lineHeight * scale + theme.borderWidth.regular * 2));
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{
      width: diameter, height: diameter, borderRadius: theme.radius.full, alignItems: 'center', justifyContent: 'center',
      borderWidth: theme.borderWidth.regular, borderColor: tone === 'accent' ? theme.colors.accent : theme.colors.border,
    }}>
      <AppText variant="caption" tone={tone}>{number}</AppText>
    </View>
  );
}

// 投目の 1 行。番号の丸・注ぎ始め・注ぎ終わり・累計湯量を並べ、言葉は読み上げに持たせる。
// 行の上下に余白を取り、行を重ねても番号の丸どうしが接しない。
// 注ぎ始めと注ぎ終わりは、投目のボタンと同じアイコンで見分ける。live は注いでいる投目で、注ぎ終わりの代わりに強調色の点を出す。
// field は累計湯量の数字の代わりに置く入力欄。読み上げの要素（行）の中に入れると欄が隠れるので、行の隣に置く。大きな文字では行の下に回す。
export function StepLine({ number, start, end, water, live = false, label, value, field }: {
  number: number; start: number; end: number | null; water: number | null; live?: boolean; label: string; value: string; field?: ReactNode;
}) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  const time = (icon: 'pourStart' | 'pourEnd', seconds: number | null) => (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: theme.space.sm }}>
      <Icon name={icon} size="small" tone={live ? 'accent' : 'textMuted'} />
      {icon === 'pourEnd' && live
        ? <View style={{ width: theme.size.tasteDot, height: theme.size.tasteDot, borderRadius: theme.radius.full, backgroundColor: theme.colors.accent }} />
        : <AppText variant="number" tone={seconds === null ? 'textMuted' : live ? 'accent' : 'text'}>{seconds === null ? '-' : formatClock(seconds)}</AppText>}
    </View>
  );
  const line = (
    <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel={label} accessibilityValue={{ text: value }}
      style={{ flex: field && !stacked ? 1 : undefined, flexDirection: 'row', alignItems: 'center', gap: theme.space.lg, minHeight: theme.size.touch, paddingVertical: theme.space.sm }}>
      <OrdinalBadge number={number} tone={live ? 'accent' : 'textMuted'} />
      {time('pourStart', start)}
      {time('pourEnd', end)}
      {!field && water !== null && (
        <AppText>
          <AppText variant="number">{water}</AppText>
          <AppText variant="caption" tone="textMuted"> g</AppText>
        </AppText>
      )}
    </View>
  );
  if (!field) return line;
  return (
    <View style={{ flexDirection: stacked ? 'column' : 'row', alignItems: stacked ? 'stretch' : 'center', gap: stacked ? theme.space.xs : theme.space.lg }}>
      {line}
      <View style={{ width: stacked ? undefined : theme.size.pourWater }}>{field}</View>
    </View>
  );
}

// 挽き目の向き。数字が小さい（↓）ほど細かく、大きい（↑）ほど粗い。提案の矢印と同じ向き。
function GrindScale() {
  const theme = useTheme();
  const scale = useTextScale('caption');
  const side = (icon: 'down' | 'up', word: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.xs }}>
      <Icon name={icon} size="small" scale={scale} />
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

// 抽出条件の入力。欄の上にアイコンと名前、欄の中の右に単位を出す。空欄は未入力。
// 欄は 2 列に並べ、大きな文字では数字と単位が切れないよう 1 列に積む。
export function ConditionsEditor({ form, onChange, disabled }: { form: ConditionsForm; onChange: (field: ConditionField, value: string) => void; disabled: boolean }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= theme.layout.stackFontScale;
  // 欄の名前の左の印は、名前の文字と同じ倍率で大きくする。
  const markScale = useTextScale('overline');
  const result = validateConditions(form);
  const errors = result.valid ? {} : result.errors;
  const half = { flexGrow: 1, flexBasis: theme.layout.halfBasis };
  return (
    <View style={{ flexDirection: stacked ? 'column' : 'row', flexWrap: stacked ? 'nowrap' : 'wrap', gap: theme.space.lg }}>
      {fields.map(({ field, name, label, unit, inputMode }) => (
        <View key={field} style={[!stacked && half, { gap: theme.space.sm }]}>
          <TextField
            label={label}
            mark={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.sm, minHeight: theme.size.icon }}>
                <FieldMark field={field} scale={markScale} />
                <AppText variant="overline" tone="textMuted">{name}</AppText>
              </View>
            }
            value={form[field]}
            onChangeText={(value) => onChange(field, value)}
            unit={unit}
            inputMode={inputMode}
            editable={!disabled}
            error={errors[field]}
          />
          {field === 'grind' && <GrindScale />}
        </View>
      ))}
    </View>
  );
}
