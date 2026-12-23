import type { InputIssue } from '@/domain/types';
import { typeClock } from '@/logic/timer';
import type { TypographyName } from '../theme';
import { NumberField } from './NumberField';

type ClockFieldProps = {
  label: string;
  value: string;
  editable: boolean;
  onChange: (value: string) => void;
  error?: InputIssue;
  variant?: TypographyName;
  maxScale?: number;
};

// 「分:秒」の時刻を、数字のキーボードで打つ欄。打つのは数字だけで、末尾の 2 桁が秒、その前が分になり、打つたびに「分:秒」の形で出る。
// 消すと末尾から 1 桁ずつ消え、数字がなくなれば空欄になる。欄の幅は「99:59」が収まる 5 文字分。
export function ClockField({ label, value, editable, onChange, error, variant, maxScale }: ClockFieldProps) {
  return (
    <NumberField label={label} value={value} editable={editable} onChangeText={(next) => onChange(typeClock(value, next))} error={error}
      inputMode="numeric" variant={variant} digits={5} maxScale={maxScale} />
  );
}
