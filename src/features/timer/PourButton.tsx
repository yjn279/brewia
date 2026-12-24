import type { StyleProp, ViewStyle } from 'react-native';
import { Button } from '@/components';
import type { Pour } from '@/domain/types';
import { nextPourStep } from '@/logic/pours';

// 投目のボタン。押すたびに、注いでいる投目の注ぎ終わりか、次の投目の注ぎ始めを記録する。注いでいる最中だけ強調色にし、画面をほとんど見ずに見分けられるようにする。
export function PourButton({ pours, busy, disabled, onPress, style }: { pours: readonly Pour[]; busy?: boolean; disabled?: boolean; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  const { number, phase } = nextPourStep(pours);
  const starting = phase === 'start';
  return (
    <Button label={`${number}投目`} accessibilityLabel={`${number} 投目の${starting ? '注ぎ始め' : '注ぎ終わり'}`}
      icon={starting ? 'pourStart' : 'pourEnd'} tone={starting ? 'primary' : 'accent'} busy={busy} disabled={disabled} onPress={onPress} style={style} />
  );
}
