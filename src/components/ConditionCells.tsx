import type { ReactNode } from 'react';
import { View } from 'react-native';
import type { BrewConditions } from '@/domain/types';
import { dialStarts } from '@/logic/dial';
import { useTheme } from '../theme';
import { CellGroup, CellRow } from './Cell';
import { conditionFields, type ConditionField, type Delta } from './conditions';
import { NumberCell } from './NumberCell';

// 抽出条件の数字を、1 枚のまとまりの面に、同じ幅で 1 段に並べる。大きな文字では 1 列に積む。children はそのすぐ上に置く面（総抽出時間）。
// onChange がなければ読むだけになり、面が消える。deltas は提案の動きで、その項目の単位の代わりに出す。
export function ConditionCells({ conditions, onChange, disabled, deltas, children }: {
  conditions: BrewConditions; onChange?: (field: ConditionField, value: number | null) => void; disabled?: boolean;
  deltas?: Partial<Record<ConditionField, Delta>>; children?: ReactNode;
}) {
  const { space } = useTheme();
  const cells = conditionFields.map(({ field, name, unit, hint }) => (
    <NumberCell key={field} kind={field} variant="condition" label={name} name={name} unit={unit} hint={hint} value={conditions[field]} start={dialStarts[field]}
      onChange={onChange && ((value) => onChange(field, value))} disabled={disabled} delta={deltas?.[field]} />
  ));
  return (
    <View style={{ gap: space.sm }}>
      {children}
      <CellGroup shown={onChange !== undefined}><CellRow>{cells}</CellRow></CellGroup>
    </View>
  );
}
