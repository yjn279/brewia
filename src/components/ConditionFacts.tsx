import { createRef, useState, type ReactNode } from 'react';
import { InputAccessoryView, Keyboard, useWindowDimensions, View, type TextInputInstance } from 'react-native';
import type { BrewConditions } from '@/domain/types';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { Icon } from './Icon';
import { TextField } from './TextField';
import { conditionFacts, conditionInputs, spokenConditions, validateConditions, type ConditionField, type ConditionsForm } from './conditions';

// 条件の項目の印。数字の上で意味が取れる大きさと濃さにする。scale は欄の名前と並べるときの、名前の文字の倍率。
export function FieldMark({ field, scale }: { field: ConditionField; scale?: number }) {
  return <Icon name={field} size="field" tone="text" scale={scale} />;
}

// 提案が示す、項目の数字の動き。
// pending は反映できる差分、applied は反映済み、manual は条件に入らず手元で合わせる差分、blocked はもう動かせないこと。
// 反映済みは控えめな色で小さく、それ以外は強調色で一段大きく示す。
export type Delta = { direction: 'up' | 'down'; amount: number | null; look: 'pending' | 'applied' | 'manual' | 'blocked' };

function DeltaMark({ delta }: { delta: Delta }) {
  const theme = useTheme();
  const applied = delta.look === 'applied';
  const tone = applied ? 'textMuted' : 'accent';
  const outlined = delta.look === 'manual' || delta.look === 'blocked';
  return (
    <View style={{
      flexDirection: 'row', alignItems: 'center', gap: theme.space.xs, paddingHorizontal: theme.space.sm,
      borderRadius: theme.radius.full, borderWidth: theme.borderWidth.regular, borderColor: outlined ? theme.colors.accent : 'transparent',
    }}>
      <Icon name={delta.look === 'blocked' ? 'blocked' : delta.direction} tone={tone} size={applied ? 'small' : 'field'} />
      {delta.look !== 'blocked' && delta.amount !== null && <AppText variant={applied ? 'overline' : 'label'} tone={tone} style={{ fontVariant: ['tabular-nums'] }}>{delta.amount}</AppText>}
    </View>
  );
}

type Deltas = Partial<Record<ConditionField, Delta>>;

// 4 つの項目を横に並べる。大きな文字では折り返す。
function FactRow({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: theme.space.lg, columnGap: theme.space.sm }}>{children}</View>;
}

// 1 つの項目の列。上に項目の印、中ほどに数字、提案があれば数字の下に動きを示す。動きは「次の一杯」の読み上げが告げるので、読み上げから隠す。
function FactColumn({ field, deltas, children }: { field: ConditionField; deltas?: Deltas; children: ReactNode }) {
  const theme = useTheme();
  const delta = deltas?.[field];
  return (
    <View style={{ alignItems: 'center', gap: theme.space.xs }}>
      <View style={{ minHeight: theme.size.icon, justifyContent: 'center' }}><FieldMark field={field} /></View>
      {children}
      {deltas !== undefined && Object.keys(deltas).length > 0 && (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ minHeight: theme.size.icon, justifyContent: 'center' }}>
          {delta && <DeltaMark delta={delta} />}
        </View>
      )}
    </View>
  );
}

// 抽出条件を、項目の印と数字で読むだけの形で並べる。
export function ConditionFacts({ conditions, deltas }: { conditions: BrewConditions; deltas?: Deltas }) {
  return (
    <View accessible accessibilityRole="text" accessibilityLanguage="ja-JP" accessibilityLabel="抽出条件" accessibilityValue={{ text: spokenConditions(conditions) }}>
      <FactRow>
        {conditionFacts(conditions).map(({ field, value, unit, unset }) => (
          <FactColumn key={field} field={field} deltas={deltas}>
            <AppText>
              <AppText variant="figure" tone={unset ? 'textMuted' : 'text'}>{value}</AppText>
              {unit && <AppText variant="caption" tone="textMuted">{` ${unit}`}</AppText>}
            </AppText>
          </FactColumn>
        ))}
      </FactRow>
    </View>
  );
}

// 抽出条件を、読むだけの形と同じ並びの数字の欄で入力する。空欄は未入力。誤りのある欄は輪郭を危険色にし、理由は欄の読み上げが告げる。
// 数字のキーボードには送るキーがないので、キーボードの上のバーの右端のボタンで次の欄へ移り、最後の欄ではキーボードを閉じる。
// バーは 1 つの欄にしか付かない（同じ名前の欄が複数あると最初の欄だけに付く）ので、欄ごとに置く。
export function ConditionInputs({ form, onChange, deltas, disabled }: { form: ConditionsForm; onChange: (form: ConditionsForm) => void; deltas?: Deltas; disabled: boolean }) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const [inputs] = useState(() => conditionInputs.map(() => createRef<TextInputInstance>()));
  const result = validateConditions(form);
  const errors = result.valid ? {} : result.errors;
  const bar = (field: ConditionField) => `condition-input-${field}`;
  return (
    <>
      <FactRow>
        {conditionInputs.map(({ field, label, unit }, index) => (
          <FactColumn key={field} field={field} deltas={deltas}>
            <TextField
              ref={inputs[index]}
              label={label}
              mark={null}
              variant="figure"
              value={form[field]}
              onChangeText={(value) => onChange({ ...form, [field]: value })}
              unit={unit}
              inputMode="decimal"
              inputAccessoryViewID={bar(field)}
              editable={!disabled}
              error={errors[field]}
              errorText={false}
            />
          </FactColumn>
        ))}
      </FactRow>
      {conditionInputs.map(({ field }, index) => {
        const last = index === conditionInputs.length - 1;
        return (
          <InputAccessoryView key={field} nativeID={bar(field)} backgroundColor={theme.colors.surface}>
            <View style={{
              width, flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: theme.space.sm,
              borderTopWidth: theme.borderWidth.regular, borderTopColor: theme.colors.border,
            }}>
              <Button
                label={last ? '入力を終える' : '次の数字'}
                icon={last ? 'selected' : 'forward'}
                iconOnly
                variant="quiet"
                onPress={() => (last ? Keyboard.dismiss() : inputs[index + 1].current?.focus())}
              />
            </View>
          </InputAccessoryView>
        );
      })}
    </>
  );
}
