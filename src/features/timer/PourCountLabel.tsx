import { AppText } from '@/components';
import type { PourCount } from './progress';

// 上端の行の投の数。左右のボタンの間に 1 行で収める。
export function PourCountLabel({ count }: { count: PourCount }) {
  return (
    <AppText variant="button" numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={count.spoken} style={{ textAlign: 'center' }}>{count.text}</AppText>
  );
}
