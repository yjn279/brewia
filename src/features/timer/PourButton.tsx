import { Button } from '@/components';
import type { Pour } from '@/domain/types';
import { spokenPlan } from '@/logic/plan';
import { nextPourStep } from '@/logic/pours';

// 投目のボタン。押すたびに、注いでいる投目の注ぎ終わりか、次の投目の注ぎ始めを記録する。注いでいる最中だけ強調色にし、画面をほとんど見ずに見分けられるようにする。
// plan は投目の予定で、次に押す時刻とどこまで注ぐかを、読み上げの値で告げる。
export function PourButton({ pours, plan, busy, onPress }: { pours: readonly Pour[]; plan: readonly Pour[]; busy: boolean; onPress: () => void }) {
  const { number, phase } = nextPourStep(pours);
  const starting = phase === 'start';
  return (
    <Button label={`${number}投目`} accessibilityLabel={`${number} 投目の${starting ? '注ぎ始め' : '注ぎ終わり'}`} accessibilityValue={spokenPlan(pours, plan)}
      icon={starting ? 'pourStart' : 'pourEnd'} tone={starting ? 'primary' : 'accent'} busy={busy} onPress={onPress} />
  );
}
